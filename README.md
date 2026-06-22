# AXIOM // CORE
### Decentralized Data Availability & AI State Orchestration Engine

A premium, high-contrast MLOps and decentralized state ledger platform. This architecture leverages **Google Gemini (genai)** to parse autonomous task objectives into logical node arrays, links them into a persistent cryptographic blockchain timeline via **SQLite**, and provides validation gateways using the **0G Storage Protocol**.

---

## 🛠️ Tech Stack Matrix

* **Brain Layer:** FastAPI (Python) + Google GenAI Engine (`gemini-1.5-flash`)
* **Persistence Layer:** SQLite3 (Relational state-transition storage)
* **Cryptographic Layer:** `@0gfoundation/0g-storage-ts-sdk` + `ethers.js`
* **Interface Layer:** React (TypeScript) + Vite + Tailwind CSS (Monochrome Editorial Layout)

---

## 🚀 Quickstart Ledger

### 1. Backend Synchronization
Ensure you have your Gemini API key configured in your local environment, then initialize the Python Uvicorn engine:
```bash
cd backend
$env:GEMINI_API_KEY="AIzaSyYourKeyHere"
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload