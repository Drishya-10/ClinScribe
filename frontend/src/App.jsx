
import React, { useState, useRef } from "react";
import {
  Activity,
  AudioLines,
  FileText,
  CheckCircle,
  UserRound,
  Mic,
  LoaderCircle,
  Upload,
  Square,
  Play,
  AlertTriangle
} from "lucide-react";

const API = "http://localhost:8000";

const sampleTranscript = `Patient: I have had a fever for three days and difficulty breathing since yesterday.
Nurse: The patient's temperature is 101 degrees Fahrenheit and oxygen saturation is 94 percent.
Doctor: Continue monitoring oxygen saturation. Review the patient again this evening.`;

export default function App() {
  const [patient, setPatient] = useState({
    patient_name: "",
    patient_age: "",
    patient_id: ""
  });

  const [sessionId, setSessionId] = useState(null);
  const [transcript, setTranscript] = useState("");
  const [note, setNote] = useState(null);
  const [status, setStatus] = useState("Not started");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Audio states
  const [audioFile, setAudioFile] = useState(null);
  const [recording, setRecording] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [language, setLanguage] = useState("");
  const [segments, setSegments] = useState([]);
  const [speakerInfo, setSpeakerInfo] = useState("");

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  async function getResponse(response) {
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Something went wrong.");
    }

    return data;
  }

  // -----------------------------
  // CREATE PATIENT SESSION
  // -----------------------------

  async function createSession() {
    setError("");

    if (
      !patient.patient_name.trim() ||
      !patient.patient_age ||
      !patient.patient_id.trim()
    ) {
      setError("Please complete all patient details.");
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(`${API}/patients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patient,
          patient_age: Number(patient.patient_age)
        })
      });

      const data = await getResponse(response);

      setSessionId(data.session_id);
      setStatus("Session created");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // -----------------------------
  // AUDIO FILE SELECTION
  // -----------------------------

  function handleAudioSelection(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "audio/wav",
      "audio/mpeg",
      "audio/mp3",
      "audio/mp4",
      "audio/x-m4a",
      "audio/ogg",
      "audio/flac",
      "audio/webm"
    ];

    const allowedExtensions =
      /\.(wav|mp3|mp4|mpeg|mpga|m4a|ogg|flac|webm)$/i;

    if (
      !allowedTypes.includes(file.type) &&
      !allowedExtensions.test(file.name)
    ) {
      setError("Please select a supported audio file.");
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setError("Audio file must be smaller than 25 MB.");
      return;
    }

    setError("");
    setAudioFile(file);
    setStatus("Audio selected");
  }

  // -----------------------------
  // START MICROPHONE RECORDING
  // -----------------------------

  async function startRecording() {
    setError("");

    if (!sessionId) {
      setError("Create a patient session before recording.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      let mimeType = "";

      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
        mimeType = "audio/webm;codecs=opus";
      } else if (MediaRecorder.isTypeSupported("audio/webm")) {
        mimeType = "audio/webm";
      }

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : {}
      );

      audioChunksRef.current = [];

      recorder.ondataavailable = event => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });

        const extension = blob.type.includes("mp4") ? "mp4" : "webm";

        const file = new File(
          [blob],
          `consultation-${Date.now()}.${extension}`,
          { type: blob.type }
        );

        setAudioFile(file);
        setStatus("Recording completed");

        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();

      setRecording(true);
      setStatus("Recording");
    } catch (err) {
      setError(
        "Microphone access failed. Please allow microphone permissions."
      );
    }
  }

  // -----------------------------
  // STOP MICROPHONE RECORDING
  // -----------------------------

  function stopRecording() {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }

    setRecording(false);
  }

  // -----------------------------
  // UPLOAD AUDIO AND TRANSCRIBE
  // -----------------------------

  async function uploadAudio() {
    setError("");

    if (!sessionId) {
      setError("Create a patient session first.");
      return;
    }

    if (!audioFile) {
      setError("Please record or select an audio file.");
      return;
    }

    try {
      setUploadingAudio(true);
      setStatus("Transcribing audio");

      const formData = new FormData();

      formData.append("file", audioFile);

      if (language) {
        formData.append("language", language);
      }

      const response = await fetch(
        `${API}/sessions/${sessionId}/audio`,
        {
          method: "POST",
          body: formData
        }
      );

      const data = await getResponse(response);

      setTranscript(data.transcript || "");
      setSegments(data.segments || []);
      setSpeakerInfo(data.speaker_identification || "");

      setStatus("Transcription completed");
    } catch (err) {
      setError(err.message);
      setStatus("Transcription failed");
    } finally {
      setUploadingAudio(false);
    }
  }

  // -----------------------------
  // SAVE TRANSCRIPT AND GENERATE NOTE
  // -----------------------------

  async function generateNote() {
    setError("");

    if (!sessionId) {
      setError("Create a patient session first.");
      return;
    }

    if (!transcript.trim()) {
      setError("Enter or transcribe a consultation first.");
      return;
    }

    try {
      setLoading(true);

      setStatus("Saving transcript");

      const saveResponse = await fetch(
        `${API}/sessions/${sessionId}/transcript`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript })
        }
      );

      await getResponse(saveResponse);

      setStatus("Generating clinical note");

      const response = await fetch(
        `${API}/sessions/${sessionId}/generate`,
        { method: "POST" }
      );

      const data = await getResponse(response);

      setNote(data.clinical_note);
      setStatus("Awaiting review");
    } catch (err) {
      setError(err.message);
      setStatus("Generation failed");
    } finally {
      setLoading(false);
    }
  }

  // -----------------------------
  // EDIT CLINICAL NOTE
  // -----------------------------

  function updateNote(section, index, value) {
    setNote(current => ({
      ...current,
      [section]: current[section].map((item, i) =>
        i === index ? value : item
      )
    }));
  }

  function updateSummary(value) {
    setNote(current => ({
      ...current,
      summary: value
    }));
  }

  // -----------------------------
  // APPROVE CLINICAL NOTE
  // -----------------------------

  async function approveNote() {
    setError("");

    if (!note || !sessionId) {
      setError("No clinical note available for approval.");
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(
        `${API}/sessions/${sessionId}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            approved: true,
            edited_note: note
          })
        }
      );

      await getResponse(response);

      setStatus("Approved");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // -----------------------------
  // CLINICAL NOTE SECTION
  // -----------------------------

  function renderNoteSection(key, title) {
    const items = Array.isArray(note?.[key]) ? note[key] : [];

    return (
      <div className="note-section" key={key}>
        <h4>{title}</h4>

        {items.length === 0 && (
          <p className="muted">No information recorded.</p>
        )}

        {items.map((item, index) => (
          <textarea
            key={index}
            value={typeof item === "string" ? item : JSON.stringify(item)}
            rows={2}
            onChange={e =>
              updateNote(key, index, e.target.value)
            }
          />
        ))}
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Activity size={27} />
          <span>ClinScribe</span>
        </div>

        <p className="nav-label">WORKSPACE</p>

        <div className="nav-item active">
          <UserRound size={18} /> Patient session
        </div>

        <div className="nav-item">
          <FileText size={18} /> Clinical documents
        </div>

        <div className="sidebar-bottom">
          <span className="status-dot" />
          Prototype environment
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h2>Clinical workspace</h2>
            <p>Voice-first clinical documentation</p>
          </div>

          <span className={`status-pill ${status === "Approved" ? "approved" : ""}`}>
            {status}
          </span>
        </header>

        <div className="content">
          <section className="welcome">
            <div>
              <p className="eyebrow">CLINICAL DOCUMENTATION ASSISTANT</p>
              <h1>Good day, Doctor.</h1>
              <p>Capture conversations. Generate structured clinical notes.</p>
            </div>

            <AudioLines size={54} />
          </section>

          {error && <div className="error">{error}</div>}

          {/* PATIENT INFORMATION */}

          <div className="section-heading">
            <h3>01. Patient information</h3>
            <span>Session setup</span>
          </div>

          <section className="panel patient-panel">
            <div className="form-grid">
              <label>
                Patient name
                <input
                  placeholder="Enter patient name"
                  value={patient.patient_name}
                  onChange={e =>
                    setPatient({
                      ...patient,
                      patient_name: e.target.value
                    })
                  }
                  disabled={!!sessionId}
                />
              </label>

              <label>
                Age
                <input
                  type="number"
                  min="0"
                  placeholder="Age"
                  value={patient.patient_age}
                  onChange={e =>
                    setPatient({
                      ...patient,
                      patient_age: e.target.value
                    })
                  }
                  disabled={!!sessionId}
                />
              </label>

              <label>
                Patient ID
                <input
                  placeholder="e.g. DEMO001"
                  value={patient.patient_id}
                  onChange={e =>
                    setPatient({
                      ...patient,
                      patient_id: e.target.value
                    })
                  }
                  disabled={!!sessionId}
                />
              </label>
            </div>

            <button
              className="primary-button"
              onClick={createSession}
              disabled={loading || !!sessionId}
            >
              <UserRound size={17} />
              {sessionId ? "Session created" : "Create patient session"}
            </button>
          </section>

          {/* CONSULTATION INPUT */}

          <div className="section-heading">
            <h3>02. Consultation input</h3>
            <span>Voice / transcript</span>
          </div>

          <section className="panel">
            <div className="recording-heading">
              <div className="recording-icon">
                <Mic size={22} />
              </div>

              <div>
                <h4>Voice recording and transcription</h4>
                <p>Record a consultation or upload an existing recording.</p>
              </div>
            </div>

            <div className="action-row">
              {!recording ? (
                <button
                  className="primary-button"
                  onClick={startRecording}
                  disabled={!sessionId || loading || uploadingAudio}
                >
                  <Mic size={17} />
                  Start recording
                </button>
              ) : (
                <button
                  className="approve-button"
                  onClick={stopRecording}
                >
                  <Square size={17} />
                  Stop recording
                </button>
              )}
            </div>

            <label>
              Upload audio file
              <input
                type="file"
                accept=".wav,.mp3,.mp4,.mpeg,.mpga,.m4a,.ogg,.flac,.webm,audio/*"
                onChange={handleAudioSelection}
                disabled={!sessionId || recording || uploadingAudio}
              />
            </label>

            {audioFile && (
              <p className="helper">
                Selected: {audioFile.name} (
                {(audioFile.size / (1024 * 1024)).toFixed(2)} MB)
              </p>
            )}

            <label>
              Transcription language
              <select
                value={language}
                onChange={e => setLanguage(e.target.value)}
                disabled={uploadingAudio}
              >
                <option value="">Automatic detection</option>
                <option value="en">English</option>
                <option value="ml">Malayalam</option>
                <option value="kn">Kannada</option>
                <option value="hi">Hindi</option>
              </select>
            </label>

            <button
              className="primary-button"
              onClick={uploadAudio}
              disabled={!audioFile || !sessionId || uploadingAudio || recording}
            >
              {uploadingAudio
                ? <LoaderCircle className="spin" size={17} />
                : <Upload size={17} />}
              {uploadingAudio ? "Transcribing..." : "Upload and transcribe"}
            </button>

            {segments.length > 0 && (
              <div className="transcription-info">
                <h4>Transcription segments</h4>

                {segments.map((segment, index) => (
                  <div key={index} className="note-section">
                    <p>
                      <strong>
                        {segment.start != null
                          ? `${Number(segment.start).toFixed(1)}s`
                          : "Time unavailable"}
                      </strong>
                      {" — "}
                      {segment.text}
                    </p>
                    <p className="muted">
                      Speaker: {segment.speaker || "Unknown"}
                    </p>
                  </div>
                ))}

                {speakerInfo && (
                  <p className="helper">{speakerInfo}</p>
                )}
              </div>
            )}

            <div className="recording-heading">
              <div>
                <h4>Consultation transcript</h4>
                <p>Edit the transcript or load a sample conversation.</p>
              </div>
            </div>

            <textarea
              value={transcript}
              onChange={e => setTranscript(e.target.value)}
              placeholder={"Patient: Describe your symptoms...\nNurse: Share clinical observations...\nDoctor: Give instructions..."}
              rows={7}
            />

            <div className="action-row">
              <button
                className="secondary-button"
                onClick={() => {
                  setTranscript(sampleTranscript);
                  setSegments([]);
                  setStatus("Sample transcript loaded");
                }}
              >
                Load sample conversation
              </button>

              <button
                className="primary-button"
                onClick={generateNote}
                disabled={loading || uploadingAudio || !sessionId}
              >
                {loading
                  ? <LoaderCircle className="spin" size={17} />
                  : <FileText size={17} />}
                Generate clinical note
              </button>
            </div>

            <p className="helper">
              Audio transcription is processed through the Groq API.
              Review the transcript before generating the clinical draft.
            </p>
          </section>

          {/* CLINICAL DOCUMENT */}

          {note && (
            <>
              <div className="section-heading">
                <h3>03. Generated clinical document</h3>
                <span>Editable draft</span>
              </div>

              <section className="panel document">
                <div className="document-header">
                  <div>
                    <h3>Clinical handover report</h3>
                    <p>
                      {patient.patient_name} · {patient.patient_id}
                    </p>
                  </div>

                  <FileText size={25} />
                </div>

                <div className="note-section">
                  <h4>Clinical summary</h4>
                  <textarea
                    value={note.summary || ""}
                    rows={3}
                    onChange={e => updateSummary(e.target.value)}
                  />
                </div>

                {renderNoteSection(
                  "presenting_symptoms",
                  "Presenting symptoms"
                )}

                {renderNoteSection(
                  "clinical_observations",
                  "Clinical observations"
                )}

                {renderNoteSection(
                  "doctor_instructions",
                  "Doctor instructions"
                )}

                {renderNoteSection(
                  "follow_up",
                  "Follow-up"
                )}

                <div className="note-section">
                  <h4>
                    <AlertTriangle size={16} /> Contradictions
                  </h4>
                  {renderNoteSection(
                    "contradictions",
                    "Conflicting information"
                  )}
                </div>

                {renderNoteSection(
                  "missing_information",
                  "Missing information"
                )}

                {renderNoteSection(
                  "uncertainties",
                  "Uncertainties"
                )}

                <div className="warning">
                  <strong>Verification required</strong>
                  <p>
                    This is an AI-assisted draft. Verify all information
                    against the original conversation before approval.
                  </p>
                </div>

                <button
                  className="approve-button"
                  onClick={approveNote}
                  disabled={loading || status === "Approved"}
                >
                  <CheckCircle size={18} />
                  {status === "Approved"
                    ? "Document approved"
                    : "Approve clinical document"}
                </button>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
