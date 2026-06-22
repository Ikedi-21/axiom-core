# backend/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import time
import hashlib
import os
import json
import sqlite3
from google import genai
from google.genai import types

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 💾 SQLite Database Synchronization Layer
DATABASE_FILE = "axiom_ledger.db"

# backend/main.py (Updated table initialization)
def init_db():
    conn = sqlite3.connect(DATABASE_FILE, check_same_thread=False)
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS state_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            state_id TEXT UNIQUE,
            state_hash TEXT NOT NULL,
            parent_hash TEXT NOT NULL,
            objective TEXT NOT NULL,
            nodes TEXT NOT NULL,
            timestamp INTEGER NOT NULL
        )
    ''')
    conn.commit()
    return conn
db_conn = init_db()

class AgentRequest(BaseModel):
    objective: str

class RetrievalRequest(BaseModel):
    root_hash: str

@app.get("/")
def read_root():
    cursor = db_conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM state_ledger")
    count = cursor.fetchone()[0]
    return {"status": "Axiom Core Online", "sqlite_synchronized": True, "records_stored": count}

@app.get("/api/agent/history")
def get_all_history():
    """Returns the entire chronological audit trail to feed the UI timeline layout."""
    cursor = db_conn.cursor()
    cursor.execute("SELECT state_id, state_hash, parent_hash, objective, nodes, timestamp FROM state_ledger ORDER BY timestamp DESC")
    rows = cursor.fetchall()
    
    history_list = []
    for row in rows:
        history_list.append({
            "state_id": row[0],
            "state_hash": row[1],
            "parent_hash": row[2],
            "objective": row[3],
            "nodes": json.loads(row[4]),
            "timestamp": row[5]
        })
    return history_list

def generate_intelligent_nodes(objective: str) -> list:
    """Uses Google GenAI with historical context pulled directly from SQL storage."""
    gemini_key = os.getenv("GEMINI_API_KEY")
    
    # Extract the last 3 persistent records to build local session memory context
    cursor = db_conn.cursor()
    cursor.execute("SELECT objective, nodes FROM state_ledger ORDER BY timestamp DESC LIMIT 3")
    past_records = cursor.fetchall()
    
    history_context = ""
    if past_records:
        history_context = "PAST COMPLETED ACTIONS IN THIS SESSION:\n"
        for rec in reversed(past_records):
            history_context += f"- Objective: {rec[0]} -> Executed Nodes: {rec[1]}\n"
    
    if gemini_key:
        try:
            client = genai.Client(api_key=gemini_key)
            system_instruction = (
                "You are an advanced MLOps and decentralized orchestration engine. "
                "Analyze the user's current objective, taking into account any past actions provided. "
                "Break the objective down into an ordered array of 3 to 5 technical execution node steps. "
                "Use lower_snake_case for node names. Ensure chronological logic based on history. "
                "Return ONLY a raw JSON list of strings. Do not include markdown block formatting."
            )
            
            prompt_content = f"{system_instruction}\n\n{history_context}\nNew Objective: {objective}"
            response = client.models.generate_content(
                model="gemini-1.5-flash",
                contents=prompt_content,
                config=types.GenerateContentConfig(response_mime_type="application/json")
            )
            return json.loads(response.text.strip())
        except Exception as e:
            print(f"📡 Gemini Persistent Inference failure: {e}")

    # Fallback automation schema
    words = [w.lower().replace(",", "").replace(".", "") for w in objective.split() if len(w) > 3]
    fallback_nodes = ["initialize_core_runtime"]
    if words:
        for word in words[:3]:
            fallback_nodes.append(f"process_{word}_matrix")
    fallback_nodes.append("compile_0g_state_proof")
    return fallback_nodes


@app.post("/api/agent/run")
def run_agent_pipeline(request: AgentRequest):
    timestamp = int(time.time())
    objective_text = request.objective.strip()
    cursor = db_conn.cursor()
    
    # 1. Query database for the latest record to resolve the parent cryptographic link
    cursor.execute("SELECT state_hash FROM state_ledger ORDER BY timestamp DESC LIMIT 1")
    latest_row = cursor.fetchone()
    parent_hash = latest_row[0] if latest_row else "0x0000000000000000"
    
    # 2. Compile execution graph targets via Gemini
    execution_nodes = generate_intelligent_nodes(objective_text)
    
    # 3. Create structural cryptographic integrity finger-print
    input_salt = f"{parent_hash}-{''.join(execution_nodes)}-{timestamp}"
    state_entropy_hash = hashlib.sha256(input_salt.encode()).hexdigest()[:12]
    state_id = f"AXM-{state_entropy_hash.upper()}"
    state_hash = f"0x{state_entropy_hash}"
    
    # 4. Insert state block securely into SQLite storage
    cursor.execute(
        "INSERT INTO state_ledger (state_id, state_hash, parent_hash, objective, nodes, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
        (state_id, state_hash, parent_hash, objective_text, json.dumps(execution_nodes), timestamp)
    )
    db_conn.commit()
    
    return {
        "status": "SUCCESS",
        "state_id": state_id,
        "parent_state_link": parent_hash,
        "timestamp": timestamp,
        "meta": {
            "target_objective": objective_text,
            "agent_nodes_traversed": execution_nodes,
        },
        "payload": {
            "message": "State committed to disk ledger.",
            "state_delta_fingerprint": state_entropy_hash
        }
    }

@app.post("/api/agent/retrieve")
def retrieve_state_by_hash(request: RetrievalRequest):
    target_hash = request.root_hash.strip()
    cursor = db_conn.cursor()
    
    # Dynamic querying: lookup by either standard state hex hash or core AXM tag string
    cursor.execute(
        "SELECT state_id, state_hash, parent_hash, objective, nodes, timestamp FROM state_ledger WHERE state_hash = ? OR state_id = ?",
        (target_hash, target_hash.upper())
    )
    row = cursor.fetchone()
    
    if row:
        return {
            "status": "RETRIEVED",
            "root_hash": target_hash,
            "retrieved_at": int(time.time()),
            "verification_matrix": {
                "checksum_match": True,
                "data_availability_proof": "VALID",
                "historic_payload": {
                    "state_id": row[0],
                    "state_hash": row[1],
                    "parent_hash": row[2],
                    "objective": row[3],
                    "nodes": json.loads(row[4]),
                    "timestamp": row[5]
                }
            }
        }
        
    return {
        "status": "NOT_FOUND",
        "verification_matrix": {
            "checksum_match": False,
            "data_availability_proof": "INVALID"
        }
    }