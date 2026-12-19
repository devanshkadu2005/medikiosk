# MediKiosk

A clinic intake kiosk: the patient describes the problem by voice or touch, and the doctor gets it in a queue.

Demo video: **TODO: add link**

![Body map used to mark where it hurts](docs/intake.jpg)
![Doctor's queue after a patient submits](docs/doctor.jpg)

## What it does

A patient picks one of six languages and Ayurveda or Allopathy, then describes the complaint.
The kiosk asks follow-up questions, flags warning signs and can read a photographed prescription.
A doctor signs in, reviews the queue, writes notes and signs off the visit.

## How it works

```mermaid
flowchart LR
    P[Patient] -->|voice, touch, photo| F[React kiosk]
    S[Doctor or admin] -->|password| F
    F -->|JSON over HTTP| B[Flask API]
    B --> M[("MongoDB, or memory")]
    B -. optional .-> G["Gemini: reads documents"]
    B -. optional .-> O["Ollama: questions and summaries"]
    B -. optional .-> V["Bhashini: Indian languages"]
    B -. optional .-> A["ABDM: health ID, simulated without keys"]
```

1. The patient picks a language, accepts the consent screen and picks a track.
2. They identify themselves with an ABHA health ID, or continue as the built-in demo patient.
3. They describe the complaint, mark the body area, rate the pain and answer follow-up questions.
4. They can scan a prescription or lab report; medicines and diagnoses are pulled out of the text.
5. They submit. The doctor, after signing in, sees the visit and signs it off.

## Tech stack

| Tool | Why it was chosen |
|---|---|
| React and Vite | The kiosk is many small screens with shared state; Vite gives fast reloads. |
| Tailwind (from its CDN) | Styling without separate CSS files. The CDN build suits a prototype only. |
| Flask | A small API, in the same language as the prescription parser. |
| MongoDB | A visit is nested data (answers, vitals, scan) saved as one document. |
| itsdangerous | Signed, expiring staff login tokens. It already comes with Flask. |
| i18next | Six languages from JSON files. |
| Web Speech API and Bhashini | The browser handles English and Hindi voice; Tamil, Telugu, Marathi and Bengali voice input needs Bhashini keys. |
| Gemini, with Tesseract as fallback | Gemini reads handwritten notes, which Tesseract alone did badly. |
| Ollama | Follow-up questions from a model on the same machine. Without it, a fixed decision tree is used. |

## Run it locally

Tested on Windows with PowerShell. You need Node and Python 3, and an internet connection for the styling. MongoDB is optional: without it, records are kept in memory and lost on restart.

```powershell
git clone https://github.com/devanshkadu2005/medikiosk.git; cd medikiosk
```

```powershell
npm ci
```

```powershell
python -m venv .venv; .\.venv\Scripts\python -m pip install -r backend/requirements.txt
```

```powershell
Copy-Item .env.example .env
```

Set `MK_DOCTOR_PASSWORD` and `MK_ADMIN_PASSWORD` in `.env`, then start the backend and the frontend in separate terminals:

```powershell
.\.venv\Scripts\python backend/app_mongo.py
```

```powershell
npm run dev
```

Open http://localhost:5173. The doctor portal is at `/doctor` and the admin portal at `/admin`.

This is a hackathon prototype, so use made-up patient data only. Each staff role has one shared password, patient sign-in does not verify anyone, vitals are simulated and there is no HTTPS. If you set a Gemini key, scanned documents are sent to Google.

## My role

**TODO: what I built.**

**TODO: what each teammate built.**

## Credits

Built as a team for Smart India Hackathon 2026.

- **TODO: full name** (GitHub: mayankchandak1821)
- **TODO: full name** (GitHub: palakm5)
- **TODO: confirm name, Rohan Somani**

License: **TODO: choose once the whole team agrees.**
