// frontend/src/App.tsx
import React, { useState, useEffect } from 'react';
import { Indexer, Blob as ZgBlob } from '@0gfoundation/0g-storage-ts-sdk/browser';
import { ethers } from 'ethers';

export default function App() {
  // Core Application State
  const [objective, setObjective] = useState('');
  const [logs, setLogs] = useState<any>(null);
  const [storageHash, setStorageHash] = useState('');
  const [txStatus, setTxStatus] = useState('IDLE');
  const [loading, setLoading] = useState(false);

  // Verification Matrix State
  const [inspectHash, setInspectHash] = useState('');
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [verifying, setVerifying] = useState(false);

  // 🟢 Phase 2 Timeline History Feed State
  const [history, setHistory] = useState<any[]>([]);

  // 0G Network Configuration Parameters (Galileo Testnet Defaults)
  const [rpcUrl, setRpcUrl] = useState('https://rpc-testnet.0g.ai');
  const [ingestorUrl, setIngestorUrl] = useState('https://indexer-testnet.0g.ai');
  const [privateKey, setPrivateKey] = useState('');

  // 🟢 Helper to sync history straight from SQLite storage layer
  const fetchHistory = async () => {
    try {
      const response = await fetch('http://127.0.0.1:8000/api/agent/history');
      const data = await response.json();
      setHistory(data);
    } catch (err) {
      console.error("Failed to load historical telemetry streams:", err);
    }
  };

  // Sync historical view immediately on component render mount
  useEffect(() => {
    fetchHistory();
  }, []);

  const triggerAgentPipeline = async () => {
    setLoading(true);
    setTxStatus('COMPUTING_STATE');
    try {
      const response = await fetch('http://127.0.0.1:8000/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objective }),
      });
      const agentState = await response.json();
      setLogs(agentState);

      const stateString = JSON.stringify(agentState);
      const nativeBrowserBlob = new Blob([stateString], { type: 'application/json' });
      const zgBlob = new ZgBlob(nativeBrowserBlob);

      const [tree, treeErr] = await zgBlob.merkleTree();
      if (treeErr !== null || !tree) {
        throw new Error("Failed to compile local Merkle tree topology.");
      }
      const rootHash = tree.rootHash();
      setStorageHash(rootHash);

      if (privateKey) {
        setTxStatus('BROADCASTING_TO_0G');
        const provider = new ethers.JsonRpcProvider(rpcUrl);
        const wallet = new ethers.Wallet(privateKey, provider);
        const indexer = new Indexer(ingestorUrl);
        const [tx, uploadErr] = await indexer.upload(zgBlob, 0, wallet);
        
        if (uploadErr !== null) {
          console.error("0G Upload Error:", uploadErr);
          setTxStatus('BROADCAST_FAILED');
        } else {
          setTxStatus('BROADCAST_SUCCESS');
        }
      } else {
        setTxStatus('LOCAL_PROOF_ONLY');
      }

      // 🟢 Force timeline update to pull newly generated persistent row data
      fetchHistory();

    } catch (err) {
      console.error("Pipeline disruption encountered:", err);
      setTxStatus('CRITICAL_FAILURE');
    } finally {
      setLoading(false);
    }
  };

  const verifyMerkleRootData = async () => {
    if (!inspectHash) return;
    setVerifying(true);
    try {
      const response = await fetch('http://127.0.0.1:8000/api/agent/retrieve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ root_hash: inspectHash }),
      });
      const result = await response.json();
      setVerificationResult(result);
    } catch (err) {
      console.error("Verification audit failed:", err);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white font-mono p-8 space-y-8 select-none">
      
      {/* Upper Panel: Core Dashboard Interface */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 border border-neutral-900 p-4">
        
        {/* Column 1: Network Node Configurations */}
        <div className="border border-neutral-800 p-6 bg-neutral-950 flex flex-col justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider mb-6 text-neutral-400">// Network Config</h2>
            <div className="space-y-4 text-xs">
              <div>
                <label className="text-neutral-500 block mb-1">0G EVM RPC Endpoint</label>
                <input 
                  type="text" value={rpcUrl} onChange={(e) => setRpcUrl(e.target.value)}
                  className="w-full bg-black border border-neutral-800 p-2 text-neutral-300 focus:outline-none focus:border-neutral-500"
                />
              </div>
              <div>
                <label className="text-neutral-500 block mb-1">0G Storage Ingestor URL</label>
                <input 
                  type="text" value={ingestorUrl} onChange={(e) => setIngestorUrl(e.target.value)}
                  className="w-full bg-black border border-neutral-800 p-2 text-neutral-300 focus:outline-none focus:border-neutral-500"
                />
              </div>
              <div>
                <label className="text-neutral-500 block mb-1">Operator Private Key</label>
                <input 
                  type="password" placeholder="0x... (Leave blank for emulation mode)" 
                  value={privateKey} onChange={(e) => setPrivateKey(e.target.value)}
                  className="w-full bg-black border border-neutral-800 p-2 text-neutral-300 focus:outline-none focus:border-neutral-500"
                />
              </div>
            </div>
          </div>
          <div className="text-[10px] text-neutral-600 mt-6 pt-4 border-t border-neutral-900">
            Status Matrix: <span className="text-neutral-400 font-bold">{txStatus}</span>
          </div>
        </div>

        {/* Column 2: Control Module Input Panel */}
        <div className="border border-neutral-800 p-6 flex flex-col justify-between bg-black">
          <div>
            <div className="flex justify-between items-center mb-6">
              <h1 className="text-md font-bold tracking-wider uppercase">Axiom // Core</h1>
              <span className="text-[9px] bg-neutral-900 border border-neutral-800 px-2 py-0.5 text-neutral-400">G-STAGE</span>
            </div>
            <textarea
              className="w-full bg-neutral-950 border border-neutral-800 p-4 text-xs text-neutral-300 focus:outline-none focus:border-neutral-500 transition-colors h-48 resize-none"
              placeholder="Assign background automated task parameters..."
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
            />
          </div>
          <button
            onClick={triggerAgentPipeline}
            disabled={loading || !objective}
            className="w-full bg-white text-black py-3 text-xs uppercase font-bold tracking-widest hover:bg-neutral-200 disabled:bg-neutral-900 disabled:text-neutral-600 mt-4"
          >
            {loading ? `Executing: ${txStatus}...` : 'Initialize Pipeline'}
          </button>
        </div>

        {/* Column 3: 0G Storage Ledger Panel */}
        <div className="border border-neutral-800 p-6 bg-neutral-950 flex flex-col justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider mb-6 text-neutral-400">0G Decentralized State Ledger</h2>
            {storageHash && (
              <div className="mb-6 p-4 bg-black border border-neutral-800">
                <span className="text-[10px] text-neutral-500 block mb-1 uppercase">Verified 0G Merkle Root</span>
                <span className="text-xs font-bold text-emerald-400 break-all select-all">{storageHash}</span>
              </div>
            )}
            <div className="space-y-2">
              <span className="text-[10px] text-neutral-500 uppercase block">State Object Payload</span>
              {logs ? (
                <pre className="text-[11px] text-neutral-300 overflow-x-auto bg-black p-4 border border-neutral-900 h-44 overflow-y-auto scrollbar-none">
                  {JSON.stringify(logs, null, 2)}
                </pre>
              ) : (
                <div className="text-xs text-neutral-600 italic border border-dashed border-neutral-900 p-8 text-center">
                  Awaiting state generation payload.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Middle Panel: Data Availability Retrieval Validation Loop */}
      <div className="border border-neutral-800 p-6 bg-neutral-950">
        <h2 className="text-xs font-bold uppercase tracking-wider mb-4 text-neutral-400">// 0G Data Availability Cryptographic Audit</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="md:col-span-2 space-y-4">
            <p className="text-xs text-neutral-500">Paste a compiled Merkle Root hash string to verify the payload's existence on the storage network:</p>
            <div className="flex gap-2">
              <input 
                type="text" 
                placeholder="0x... (Paste your green Merkle Root here)"
                value={inspectHash}
                onChange={(e) => setInspectHash(e.target.value)}
                className="flex-1 bg-black border border-neutral-800 p-2.5 text-xs font-mono text-neutral-300 focus:outline-none focus:border-neutral-500"
              />
              <button
                onClick={verifyMerkleRootData}
                disabled={verifying || !inspectHash}
                className="bg-neutral-900 border border-neutral-800 text-white px-6 text-xs uppercase font-bold tracking-wider hover:bg-neutral-800 disabled:opacity-40"
              >
                {verifying ? 'Auditing...' : 'Audit Proof'}
              </button>
            </div>
          </div>
          <div className="border border-neutral-900 bg-black p-4 h-24 flex flex-col justify-center">
            <span className="text-[9px] text-neutral-600 uppercase block mb-1">Audit Consensus Status</span>
            {verificationResult ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></span>
                  <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                    {verificationResult.verification_matrix.data_availability_proof} // MATCHED
                  </span>
                </div>
                {verificationResult.verification_matrix.historic_payload && (
                  <span className="text-[9px] text-neutral-500 block truncate">Obj: {verificationResult.verification_matrix.historic_payload.objective}</span>
                )}
              </div>
            ) : (
              <span className="text-xs text-neutral-700 italic">No audit requested yet.</span>
            )}
          </div>
        </div>
      </div>

      {/* 🟢 Bottom Panel: Phase 2 Persistent Visual Audit Ledger Timeline */}
      <div className="border border-neutral-800 p-6 bg-black">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">// Persistent Block-Chain Audit Stream Timeline</h2>
          <span className="text-[10px] text-neutral-600 uppercase tracking-tighter">Blocks Logged: {history.length}</span>
        </div>

        {history.length === 0 ? (
          <div className="text-xs text-neutral-600 italic border border-dashed border-neutral-900 p-12 text-center">
            Ledger stack empty. Execute a pipeline transaction above to generate the database chain matrix.
          </div>
        ) : (
          <div className="space-y-4 max-h-96 overflow-y-auto pr-2 scrollbar-none">
            {history.map((block, idx) => (
              <div 
                key={block.state_id} 
                onClick={() => {
                  setInspectHash(block.state_hash);
                  setLogs(block);
                }}
                className="group border border-neutral-900 bg-neutral-950 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:border-neutral-500 transition-colors duration-150"
              >
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-white tracking-wider uppercase bg-neutral-900 border border-neutral-800 px-1.5 py-0.5">
                      {block.state_id}
                    </span>
                    <span className="text-xs text-neutral-300 font-medium line-clamp-1 group-hover:text-white transition-colors">
                      {block.objective}
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5 text-[10px] text-neutral-500 font-mono pt-1">
                    <div><span className="text-neutral-600 font-semibold">STATE HASH:</span> <span className="text-neutral-400 group-hover:text-emerald-500 transition-colors">{block.state_hash}</span></div>
                    <div><span className="text-neutral-600 font-semibold">PARENT PTR:</span> <span className="text-neutral-400">{block.parent_hash}</span></div>
                  </div>
                </div>

                <div className="flex items-center md:flex-col justify-between md:items-end gap-2 shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-neutral-900">
                  <span className="text-[10px] bg-neutral-900 px-2 py-1 text-neutral-400 font-semibold rounded-sm">
                    {block.nodes.length} Execution Nodes
                  </span>
                  <span className="text-[9px] text-neutral-600">
                    {new Date(block.timestamp * 1000).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}