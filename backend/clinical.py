
import json
import os

from dotenv import load_dotenv
from groq import Groq

load_dotenv()

api_key = os.getenv("GROQ_API_KEY")
MODEL = os.getenv("GROQ_CHAT_MODEL", "openai/gpt-oss-20b")

if not api_key:
    raise RuntimeError("GROQ_API_KEY is missing. Add it to your .env file.")

client = Groq(api_key=api_key)


def generate_clinical_note(transcript: str) -> dict:
    """
    Convert a consultation transcript into a structured clinical draft.

    Only extract information explicitly present in the transcript.
    Never invent clinical facts or resolve contradictory information.
    """

    if not transcript or not transcript.strip():
        raise ValueError("Transcript cannot be empty.")

    system_prompt = """
You are ClinScribe, a clinical documentation assistant.

Your task is to organize a consultation transcript into a structured
clinical documentation DRAFT.

STRICT RULES:
1. Extract only facts explicitly stated in the transcript.
2. Never invent symptoms, diagnoses, medications, dosages, test results,
   vital signs, dates, or medical history.
3. Preserve the speaker attribution when the transcript provides it.
4. Do not assume that an unclear speaker is the patient or doctor.
5. Preserve numbers and units exactly as spoken.
6. Do not silently resolve contradictory statements.
7. Record conflicting values separately in contradictions.
8. Identify missing information only when it is relevant to information
   explicitly discussed in the transcript.
9. Put unclear or ambiguous statements in uncertainties.
10. Doctor instructions must contain only instructions explicitly given
    by the doctor in the transcript.
11. Do not generate a diagnosis, treatment recommendation, prescription,
    or clinical decision.
12. If a field has no supported information, return an empty array.
13. Return valid JSON only. No markdown or explanations outside JSON.

Return exactly this structure:
{
  "summary": "Short factual summary",
  "presenting_symptoms": [],
  "clinical_observations": [],
  "doctor_instructions": [],
  "follow_up": [],
  "contradictions": [],
  "missing_information": [],
  "uncertainties": []
}
"""

    response = client.chat.completions.create(
        model=MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": "Organize this transcript:\n\n" + transcript
            }
        ],
        temperature=0,
        response_format={"type": "json_object"}
    )

    content = response.choices[0].message.content

    if not content:
        raise RuntimeError("The clinical extraction model returned an empty response.")

    result = json.loads(content)

    # Ensure every expected field exists and has the correct basic type.
    expected_fields = {
        "summary": "",
        "presenting_symptoms": [],
        "clinical_observations": [],
        "doctor_instructions": [],
        "follow_up": [],
        "contradictions": [],
        "missing_information": [],
        "uncertainties": []
    }

    for field, default in expected_fields.items():
        if field not in result:
            result[field] = default

        if field != "summary" and not isinstance(result[field], list):
            result[field] = []

    if not isinstance(result["summary"], str):
        result["summary"] = ""

    return result
