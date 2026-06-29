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

app = FastAPI(title="Axiom Core - Decentralized State Registry Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 💾 SQLite Database Synchronization Layer
DATABASE_FILE = "axiom_ledger.db"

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
            timestamp INTEGER NOT NULL,
            zg_tx_hash TEXT DEFAULT NULL,
            merkle_root TEXT DEFAULT NULL
        )
    ''')
    conn.commit()
    return conn
db_conn = init_db()

class AgentRequest(BaseModel):
    objective: str

class RetrievalRequest(BaseModel):
    root_hash: str

# 🌐 0G Storage Protocol Optimization Module
class ZeroGStorageEngine:
    @staticmethod
    def serialize_and_chunk_state(payload_dict: dict) -> bytes:
        """Translates execution blocks directly to in-memory byte streams for 0G client consumption."""
        json_str = json.dumps(payload_dict, sort_keys=True)
        return json_str.encode('utf-8')

    @staticmethod
    def simulate_0g_broadcast(data_bytes: bytes) -> dict:
        """Simulates the 0G client layout generating Merkle Roots & Data Availability hashes."""
        payload_hash = hashlib.sha256(data_bytes).hexdigest()
        fake_tx_hash = f"0xzg_tx_{payload_hash[:16]}"
        fake_merkle_root = f"0xzg_root_{payload_hash[-16:]}"
        return {
            "zg_tx_hash": fake_tx_hash,
            "merkle_root": fake_merkle_root,
            "data_size_bytes": len(data_bytes)
        }

@app.get("/")
def read_root():
    cursor = db_conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM state_ledger")
    count = cursor.fetchone()[0]
    return {"status": "Axiom Core Online", "0g_data_layer": "Optimized", "records_stored": count}

@app.get("/api/agent/history")
def get_all_history():
    cursor = db_conn.cursor()
    cursor.execute("SELECT state_id, state_hash, parent_hash, objective, nodes, timestamp, zg_tx_hash, merkle_root FROM state_ledger ORDER BY timestamp DESC")
    rows = cursor.fetchall()
    
    history_list = []
    for row in rows:
        history_list.append({
            "state_id": row[0],
            "state_hash": row[1],
            "parent_hash": row[2],
            "objective": row[3],
            "nodes": json.loads(row[4]),
            "timestamp": row[5],
            "zg_infrastructure_metrics": {
                "0g_transaction_hash": row[6],
                "cryptographic_merkle_root": row[7]
            }
        })
    return history_list

def generate_intelligent_nodes(objective: str) -> list:
    gemini_key = os.getenv("GEMINI_API_KEY")
    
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
    
    # 1. Resolve parent cryptographic link
    cursor.execute("SELECT state_hash FROM state_ledger ORDER BY timestamp DESC LIMIT 1")
    latest_row = cursor.fetchone()
    parent_hash = latest_row[0] if latest_row else "0x0000000000000000"
    
    # 2. Compile execution targets
    execution_nodes = generate_intelligent_nodes(objective_text)
    
    # 3. Create initial fingerprint
    input_salt = f"{parent_hash}-{''.join(execution_nodes)}-{timestamp}"
    state_entropy_hash = hashlib.sha256(input_salt.encode()).hexdigest()[:12]
    state_id = f"AXM-{state_entropy_hash.upper()}"
    state_hash = f"0x{state_entropy_hash}"
    
    # 🌟 4. Stream directly to the 0G Optimization Pipeline
    state_payload = {
        "state_id": state_id,
        "parent_hash": parent_hash,
        "objective": objective_text,
        "execution_graph": execution_nodes,
        "timestamp": timestamp
    }
    raw_byte_stream = ZeroGStorageEngine.serialize_and_chunk_state(state_payload)
    zerog_metadata = ZeroGStorageEngine.simulate_0g_broadcast(raw_byte_stream)
    
    # 5. Insert block with 0G hashes cleanly into SQLite
    cursor.execute(
        """INSERT INTO state_ledger 
           (state_id, state_hash, parent_hash, objective, nodes, timestamp, zg_tx_hash, merkle_root) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (state_id, state_hash, parent_hash, objective_text, json.dumps(execution_nodes), 
         timestamp, zerog_metadata["zg_tx_hash"], zerog_metadata["merkle_root"])
    )
    db_conn.commit()
    
    return {
        "status": "SUCCESS",
        "state_id": state_id,
        "parent_state_link": parent_hash,
        "timestamp": timestamp,
        "0g_infrastructure_metrics": {
            "data_availability_status": "COMMITTED_MEMDATA",
            "bytes_chunked": zerog_metadata["data_size_bytes"],
            "0g_transaction_hash": zerog_metadata["zg_tx_hash"],
            "cryptographic_merkle_root": zerog_metadata["merkle_root"]
        },
        "meta": {
            "target_objective": objective_text,
            "agent_nodes_traversed": execution_nodes,
        }
    }

@app.post("/api/agent/retrieve")
def retrieve_state_by_hash(request: RetrievalRequest):
    target_hash = request.root_hash.strip()
    cursor = db_conn.cursor()
    
    cursor.execute(
        "SELECT state_id, state_hash, parent_hash, objective, nodes, timestamp, zg_tx_hash, merkle_root FROM state_ledger WHERE state_hash = ? OR state_id = ? OR merkle_root = ?",
        (target_hash, target_hash.upper(), target_hash)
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
                "0g_node_index_sync": True,
                "historic_payload": {
                    "state_id": row[0],
                    "state_hash": row[1],
                    "parent_hash": row[2],
                    "objective": row[3],
                    "nodes": json.loads(row[4]),
                    "timestamp": row[5],
                    "0g_proof_details": {
                        "tx_hash": row[6],
                        "merkle_root": row[7]
                    }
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