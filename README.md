# ClinScribe

**Every conversation matters. Every detail counts.**

ClinScribe is an AI-powered, multilingual, voice-first clinical documentation assistant designed to help healthcare professionals convert clinical conversations into structured documentation.

## Features

- Audio recording and file upload
- Speech-to-text transcription using Groq Whisper
- Multilingual transcription support
- AI-generated clinical summaries
- Structured symptoms, observations and follow-up information
- Missing information and contradiction flags
- Editable clinical notes and clinician approval

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Python, FastAPI |
| Speech Recognition | Groq Whisper |
| AI Processing | Groq LLM |
| Containerization | Docker, Docker Compose |

## Project Structure

```text
ClinicScribe/
├── frontend/
│   ├── src/
│   ├── Dockerfile
│   └── package.json
├── backend/
│   ├── main.py
│   ├── clinical.py
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── docker-compose.yml
├── .gitignore
└── README.md
```

## Requirements

- Docker Desktop
- Docker Compose
- Groq API key

## Setup and Installation

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd ClinicScribe
```

### 2. Configure environment variables

Create a `.env` file inside the backend directory.

Copy the contents of `backend/.env.example` and add your Groq API key.

```env
GROQ_API_KEY=your_groq_api_key
GROQ_STT_MODEL=whisper-large-v3
GROQ_CHAT_MODEL=openai/gpt-oss-20b
```

Never upload your `.env` file or API keys to GitHub.

### 3. Start ClinScribe using Docker

Run this command from the project root:

```bash
docker compose up --build
```

Docker automatically builds and starts both the frontend and backend.

### 4. Access the application

| Service | URL |
|---|---|
| ClinScribe Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API Documentation | http://localhost:8000/docs |

### 5. Stop the application

Press `Ctrl + C` in the terminal, then run:

```bash
docker compose down
```

## Running Without Docker

Backend:

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

## Important Notes

- The application uses Groq-hosted APIs for transcription and AI processing.
- A valid Groq API key and internet connection are required.
- Patient sessions are currently stored in backend memory and are lost when the backend restarts.
- Use synthetic patient information for demonstrations.
- AI-generated clinical documentation must be reviewed and approved by a qualified healthcare professional before use.

## License

Add your chosen project license here.
