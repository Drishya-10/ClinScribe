
import os
import uuid
from datetime import datetime, timezone
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from groq import Groq

from clinical import generate_clinical_note

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
STT_MODEL = os.getenv("GROQ_STT_MODEL", "whisper-large-v3")

if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY is missing from .env")

groq_client = Groq(api_key=GROQ_API_KEY)

app = FastAPI(
    title="ClinScribe API",
    description="Voice-first clinical documentation prototype",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

# Prototype storage only. Data disappears when the server restarts.
sessions = {}

ALLOWED_AUDIO_EXTENSIONS = {
    ".wav", ".mp3", ".mp4", ".mpeg", ".mpga",
    ".m4a", ".ogg", ".flac", ".webm"
}

MAX_AUDIO_SIZE = 25 * 1024 * 1024


# -----------------------------
# REQUEST MODELS
# -----------------------------

class PatientRequest(BaseModel):
    patient_name: str
    patient_age: Optional[int] = None
    patient_id: Optional[str] = None


class TranscriptRequest(BaseModel):
    transcript: str


class ApprovalRequest(BaseModel):
    approved: bool
    edited_note: dict = Field(default_factory=dict)


# -----------------------------
# HEALTH CHECK
# -----------------------------

@app.get("/")
def home():
    return {
        "message": "ClinScribe API is running",
        "version": "1.0.0"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "ClinScribe"
    }


# -----------------------------
# PATIENT SESSION
# -----------------------------

@app.post("/patients")
def create_patient(request: PatientRequest):
    session_id = str(uuid.uuid4())

    sessions[session_id] = {
        "session_id": session_id,
        "patient": {
            "patient_name": request.patient_name,
            "patient_age": request.patient_age,
            "patient_id": request.patient_id
        },
        "transcript": "",
        "segments": [],
        "clinical_note": None,
        "status": "created",
        "created_at": datetime.now(timezone.utc).isoformat()
    }

    return {
        "message": "Patient session created",
        "session_id": session_id,
        "patient": sessions[session_id]["patient"]
    }


def get_session_or_404(session_id: str):
    session = sessions.get(session_id)

    if session is None:
        raise HTTPException(
            status_code=404,
            detail="Patient session not found"
        )

    return session


# -----------------------------
# AUDIO TRANSCRIPTION
# -----------------------------

@app.post("/sessions/{session_id}/audio")
async def transcribe_audio(
    session_id: str,
    file: UploadFile = File(...),
    language: Optional[str] = Form(None)
):
    session = get_session_or_404(session_id)

    filename = file.filename or "recording.wav"
    extension = os.path.splitext(filename)[1].lower()

    if extension not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio format. Use WAV, MP3, M4A, MP4, OGG, FLAC or WebM."
        )

    audio_bytes = await file.read()

    if not audio_bytes:
        raise HTTPException(
            status_code=400,
            detail="Uploaded audio file is empty."
        )

    if len(audio_bytes) > MAX_AUDIO_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Audio file exceeds the 25 MB upload limit."
        )

    try:
        transcription = groq_client.audio.transcriptions.create(
            file=(filename, audio_bytes),
            model=STT_MODEL,
            response_format="verbose_json",
            timestamp_granularities=["segment"],
            temperature=0.0,
            **({"language": language} if language else {})
        )

        transcript_text = transcription.text.strip()

        if not transcript_text:
            raise HTTPException(
                status_code=422,
                detail="No speech could be transcribed from this audio."
            )

        raw_segments = getattr(transcription, "segments", None) or []
        segments = []

        for segment in raw_segments:
            segments.append({
                "start": getattr(segment, "start", None),
                "end": getattr(segment, "end", None),
                "text": getattr(segment, "text", "").strip(),
                "speaker": "Unknown"
            })

        # Groq Whisper does not identify speakers.
        # Do not assign Patient, Nurse or Doctor automatically.
        session["transcript"] = transcript_text
        session["segments"] = segments
        session["status"] = "transcribed"

        return {
            "message": "Audio transcribed successfully",
            "transcript": transcript_text,
            "segments": segments,
            "speaker_identification": "Not available from this transcription model"
        }

    except HTTPException:
        raise

    except Exception as error:
        print("Transcription error:", str(error))
        raise HTTPException(
            status_code=502,
            detail="Audio transcription failed. Check your Groq API key, model access and audio file."
        )


# -----------------------------
# MANUAL TRANSCRIPT
# -----------------------------

@app.post("/sessions/{session_id}/transcript")
def save_transcript(
    session_id: str,
    request: TranscriptRequest
):
    session = get_session_or_404(session_id)

    if not request.transcript.strip():
        raise HTTPException(
            status_code=400,
            detail="Transcript cannot be empty."
        )

    session["transcript"] = request.transcript.strip()
    session["segments"] = []
    session["status"] = "transcribed"

    return {
        "message": "Transcript saved successfully",
        "transcript": session["transcript"]
    }


# -----------------------------
# CLINICAL NOTE GENERATION
# -----------------------------

@app.post("/sessions/{session_id}/generate")
def generate_note(session_id: str):
    session = get_session_or_404(session_id)

    transcript = session.get("transcript", "")

    if not transcript.strip():
        raise HTTPException(
            status_code=400,
            detail="No transcript available. Upload audio or save a transcript first."
        )

    try:
        note = generate_clinical_note(transcript)

        session["clinical_note"] = note
        session["status"] = "draft_generated"

        return {
            "message": "Clinical draft generated successfully",
            "clinical_note": note,
            "status": "draft_generated",
            "requires_clinician_review": True
        }

    except Exception as error:
        print("Clinical generation error:", str(error))
        raise HTTPException(
            status_code=502,
            detail="Clinical note generation failed. Check your Groq model access and try again."
        )


# -----------------------------
# REVIEW AND APPROVAL
# -----------------------------

@app.post("/sessions/{session_id}/approve")
def approve_note(
    session_id: str,
    request: ApprovalRequest
):
    session = get_session_or_404(session_id)

    if session.get("clinical_note") is None:
        raise HTTPException(
            status_code=400,
            detail="Generate a clinical draft before approving it."
        )

    session["clinical_note"] = request.edited_note
    session["status"] = (
        "approved" if request.approved else "review_required"
    )

    session["reviewed_at"] = datetime.now(timezone.utc).isoformat()

    return {
        "message": (
            "Clinical draft marked as approved"
            if request.approved
            else "Clinical draft saved for further review"
        ),
        "status": session["status"],
        "clinical_note": session["clinical_note"]
    }


# -----------------------------
# RETRIEVE SESSION
# -----------------------------

@app.get("/sessions/{session_id}")
def get_session(session_id: str):
    session = get_session_or_404(session_id)

    return session
