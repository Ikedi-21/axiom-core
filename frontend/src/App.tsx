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
  const [txHash, setTxHash] = useState('');

  // Verification Matrix State
  const [inspectHash, setInspectHash] = useState('');
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [verifying, setVerifying] = useState(false);

  // Phase 2 Timeline History Feed State
  const [history, setHistory] = useState<any[]>([]);

  // 0G Network Configuration Parameters (Dynamically pulled from environment with fallbacks)
  const [rpcUrl, setRpcUrl] = useState(import.meta.env.VITE_0G_RPC_URL || 'https://rpc-testnet.0g.ai');
  const [ingestorUrl, setIngestorUrl] = useState(import.meta.env.VITE_0G_INGESTOR_URL || 'https://indexer-testnet.0g.ai');
  
  // Web3 Native Wallet Injected State
  const [account, setAccount] = useState<string>('');
  const [isConnecting, setIsConnecting] = useState(false);

  // Sync history straight from SQLite storage layer
  const fetchHistory = async () => {
    try {
      const response = await fetch('http://127.0.0.1:8000/api/agent/history');
      const data = await response.json();
      setHistory(data);
    } catch (err) {
      console.error("Failed to load historical telemetry streams:", err);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const sync = async () => {
      try {
        const response = await fetch('http://127.0.0.1:8000/api/agent/history');
        const data = await response.json();
        if (isMounted) setHistory(data);
      } catch (err) {
        console.error("Failed to load historical telemetry streams:", err);
      }
    };
    sync();
    return () => {
      isMounted = false;
    };
  }, []);

  // Native Injected Extension Handshake
  const connectWallet = async () => {
    if (!(window as any).ethereum) {
      alert("Web3 browser extension undetected. Please install MetaMask or Rabby.");
      return;
    }
    setIsConnecting(true);
    try {
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      setAccount(accounts[0]);
      setTxStatus('WALLET_CONNECTED');
    } catch (err) {
      console.error("Wallet connection failed:", err);
      setTxStatus('CONNECTION_FAILED');
    } finally {
      setIsConnecting(false);
    }
  };

  const triggerAgentPipeline = async () => {
    setLoading(true);
    setTxStatus('COMPUTING_STATE');
    setTxHash('');
    try {
      const response = await fetch('http://127.0.0.1:8000/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objective }),
      });
      const agentState = await response.json();
      setLogs(agentState);

      const backendMerkleRoot = agentState["0g_infrastructure_metrics"]?.cryptographic_merkle_root;
      if (backendMerkleRoot) {
        setStorageHash(backendMerkleRoot);
      }

      const stateString = JSON.stringify(agentState);
      const nativeBrowserBlob = new Blob([stateString], { type: 'application/json' });
      const zgBlob = new ZgBlob(nativeBrowserBlob);

      const [tree, treeErr] = await zgBlob.merkleTree();
      if (treeErr !== null || !tree) {
        throw new Error("Failed to compile local Merkle tree topology.");
      }
      
      if (!backendMerkleRoot) {
        const rootHash = tree.rootHash();
        setStorageHash(rootHash);
      }

      // Check if browser wallet is linked for real testnet validation
      if (account && (window as any).ethereum) {
        setTxStatus('BROADCASTING_TO_0G');
        
        try {
          const browserProvider = new ethers.BrowserProvider((window as any).ethereum);
          const signer = await browserProvider.getSigner();
          const indexer = new Indexer(ingestorUrl);
          
          // Execute the cryptographic upload signed natively by the judge/operator
          const [tx, uploadErr] = await indexer.upload(zgBlob, rpcUrl, signer );
          
          if (uploadErr !== null) {
            console.error("0G Upload Error:", uploadErr);
            setTxStatus('BROADCAST_FAILED');
          } else {
            if (tx && tx.hash) setTxHash(tx.hash);
            setTxStatus('BROADCAST_SUCCESS');
          }
        } catch (walletError: any) {
          console.error("Browser extension execution blocked:", walletError);
          
          // Graceful Error Intercept: Prevent UI locking if user rejects or gas fails
          if (walletError.code === 4001 || walletError.message?.includes('rejected')) {
            setTxStatus('USER_REJECTED_TX');
          } else {
            setTxStatus('BROADCAST_FAILED');
          }
        }
      } else {
        setTxStatus('LOCAL_PROOF_ONLY');
      }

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
    <div className="min-h-screen bg-black text-zinc-100 font-mono p-6 space-y-6 select-none relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none bg-linear-to-b from-transparent via-zinc-950/5 to-transparent opacity-30 animate-scanline" />
      
      {/* Upper Panel: Core Dashboard Interface Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 border border-zinc-900 bg-black p-2 relative z-10">
        
        {/* Column 1: Network Node Configurations & Web3 Handshake */}
        <div className="border border-zinc-900 p-5 bg-zinc-950/40 flex flex-col justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider mb-6 text-zinc-500">// Network Config</h2>
            <div className="space-y-4 text-xs">
              <div>
                <label className="text-zinc-600 block mb-1">0G EVM RPC Endpoint</label>
                <input 
                  type="text" value={rpcUrl} onChange={(e) => setRpcUrl(e.target.value)}
                  className="w-full bg-black border border-zinc-900 p-2 text-zinc-300 focus:outline-none focus:border-zinc-700 font-mono"
                />
              </div>
              <div>
                <label className="text-zinc-600 block mb-1">0G Storage Ingestor URL</label>
                <input 
                  type="text" 
                  placeholder="https://indexer-testnet.0g.ai" 
                  value={ingestorUrl} 
                  onChange={(e) => setIngestorUrl(e.target.value)}
                  className="w-full bg-black border border-zinc-900 p-2 text-zinc-300 focus:outline-none focus:border-zinc-700 font-mono"
                />
              </div>
              
              <div className="pt-2">
                <label className="text-zinc-600 block mb-1.5">Verification Identity Anchor</label>
                {account ? (
                  <div className="w-full bg-zinc-950 border border-zinc-900 p-2.5 flex items-center justify-between text-zinc-400 text-[11px]">
                    <span className="truncate">ADDR: {account}</span>
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full shrink-0 ml-2"></span>
                  </div>
                ) : (
                  <button 
                    onClick={connectWallet}
                    disabled={isConnecting}
                    className="w-full bg-zinc-900 border border-zinc-800 text-zinc-300 py-2.5 text-xs font-bold uppercase tracking-wider hover:bg-zinc-800 active:bg-zinc-950 transition-colors cursor-pointer rounded-none"
                  >
                    {isConnecting ? 'Connecting Extensions...' : 'Link Web3 Node Wallet'}
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="text-[10px] text-zinc-600 mt-6 pt-4 border-t border-zinc-900 font-mono flex justify-between items-center">
            <span>Status Matrix: <span className="text-zinc-400 font-bold">{txStatus}</span></span>
            {!account && <span className="text-amber-600 text-[9px] uppercase font-bold tracking-tighter">// Emulation Active</span>}
          </div>
        </div>

        {/* Column 2: Control Module Input Panel & Dynamic Typographic Logo */}
        <div className="border border-zinc-900 p-5 flex flex-col justify-between bg-black relative">
          <div>
            {/* Hero Logo Structure */}
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-zinc-950">
              <div className="flex items-center gap-2 select-none">
                <div className="relative w-5 h-5 border border-zinc-100 flex items-center justify-center font-bold text-[10px] bg-black text-white shrink-0">
                  X
                  <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-500 border border-black rounded-full"></span>
                </div>
                
                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5 leading-none">
                    <span className="text-sm font-black tracking-tighter uppercase text-white">Axiom</span>
                    <span className="text-zinc-700 font-light text-xs">//</span>
                    <span className="text-xs font-bold tracking-widest uppercase text-zinc-400">Core</span>
                  </div>
                  <span className="text-[7px] text-zinc-600 uppercase tracking-widest mt-0.5">0G STATE INDEXER</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="w-1 h-1 bg-zinc-500 rounded-full animate-pulse"></span>
                <span className="text-[8px] bg-zinc-950 border border-zinc-900 px-2 py-0.5 text-zinc-500 font-mono tracking-wider font-bold">
                  R-32.V4
                </span>
              </div>
            </div>

            <textarea
              className="w-full bg-zinc-950 border border-zinc-900 p-4 text-xs font-mono text-zinc-300 placeholder-zinc-700 focus:outline-none focus:border-zinc-700 focus:bg-black transition-all h-48 resize-none rounded-none"
              placeholder="Assign background automated task parameters..."
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
            />
          </div>
          <button
            onClick={triggerAgentPipeline}
            disabled={loading || !objective}
            className="w-full bg-zinc-100 text-black py-3 text-xs uppercase font-bold tracking-widest hover:bg-white active:bg-zinc-300 disabled:bg-zinc-900 disabled:text-zinc-600 mt-4 cursor-pointer transition-colors rounded-none"
          >
            {loading ? `Executing: ${txStatus}...` : 'Initialize Pipeline'}
          </button>
        </div>

        {/* Column 3: 0G Storage Ledger Panel */}
        <div className="border border-zinc-900 p-5 bg-zinc-950/40 flex flex-col justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider mb-6 text-zinc-500">// Decentralized State Ledger</h2>
            {storageHash && (
              <div className="mb-4 p-4 bg-black border border-zinc-900">
                <span className="text-[10px] text-zinc-600 block mb-1 uppercase tracking-wider font-bold">Active Target Proof-Root</span>
                <span className="text-xs font-bold text-emerald-400 break-all select-all">{storageHash}</span>
              </div>
            )}
            <div className="space-y-2">
              <span className="text-[10px] text-zinc-600 uppercase block font-bold tracking-wider">State Object Payload Matrix</span>
              {logs ? (
                <div className="space-y-2">
                  <pre className="text-[11px] text-zinc-400 overflow-x-auto bg-black p-4 border border-zinc-900 h-36 overflow-y-auto scrollbar-none font-mono">
                    {JSON.stringify(logs, null, 2)}
                  </pre>
                  
                  {(logs["0g_infrastructure_metrics"] || logs.zg_infrastructure_metrics || logs.merkle_root) && (
                    <div className="p-3 border border-zinc-900 bg-black space-y-1.5 text-[10px] font-mono">
                      <span className="text-zinc-600 block font-bold uppercase tracking-wider text-[9px]">// Active 0G Node Metadata</span>
                      <div className="truncate">
                        <span className="text-zinc-700 font-bold">TX_HASH:</span>{' '}
                        <span className="text-zinc-400 font-medium">
                          {logs["0g_infrastructure_metrics"]?.["0g_transaction_hash"] || 
                           logs.zg_infrastructure_metrics?.["0g_transaction_hash"] || 
                           logs.zg_tx_hash || 
                           'N/A'}
                        </span>
                      </div>
                      <div className="truncate">
                        <span className="text-zinc-700 font-bold">MERKLE:</span>{' '}
                        <span className="text-emerald-500 font-medium">
                          {logs["0g_infrastructure_metrics"]?.["cryptographic_merkle_root"] || 
                           logs.zg_infrastructure_metrics?.["cryptographic_merkle_root"] || 
                           logs.merkle_root || 
                           'N/A'}
                        </span>
                      </div>
                      {/* Live Block Explorer Proof Anchors */}
                      {txHash && (
                        <div className="pt-1.5 border-t border-zinc-950 mt-1.5">
                          <a 
                            href={`https://scan-testnet.0g.ai/tx/${txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[9px] text-emerald-400 font-bold tracking-wider underline hover:text-emerald-300 block"
                          >
                            // VERIFY TRANS-PROOF LINK ON SCAN ↗
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-zinc-700 italic border border-dashed border-zinc-900 p-8 text-center font-mono">
                  Awaiting state generation payload.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Middle Panel: Data Availability Retrieval Validation Loop */}
      <div className="border border-zinc-900 p-5 bg-zinc-950/40 relative z-10">
        <h2 className="text-xs font-bold uppercase tracking-wider mb-4 text-zinc-500">// Cryptographic Audit Matrix</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="md:col-span-2 space-y-4">
            <p className="text-xs text-zinc-600 font-mono">Input a compiled Merkle Root hash reference to cross-verify structural payload consensus records:</p>
            <div className="flex gap-2">
              <input 
                type="text" 
                placeholder="0x... (Input verification block address)"
                value={inspectHash}
                onChange={(e) => {
                  setInspectHash(e.target.value);
                  setVerificationResult(null); // Clear lookup history immediately on input change
                }}
                className="flex-1 bg-black border border-zinc-900 p-2.5 text-xs font-mono text-zinc-300 focus:outline-none focus:border-zinc-700 rounded-none"
              />
              <button
                onClick={verifyMerkleRootData}
                disabled={verifying || !inspectHash}
                className="bg-zinc-900 border border-zinc-800 text-zinc-300 px-6 text-xs uppercase font-bold tracking-wider hover:bg-zinc-800 disabled:opacity-40 cursor-pointer rounded-none transition-colors"
              >
                {verifying ? 'Auditing...' : 'Audit Proof'}
              </button>
            </div>
          </div>
          <div className="border border-zinc-900 bg-black p-4 h-24 flex flex-col justify-center">
            <span className="text-[9px] text-zinc-600 uppercase block mb-1 font-mono tracking-wider">Audit Consensus Status</span>
            {verificationResult ? (
              <div className="space-y-1 font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                  <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                    {verificationResult.verification_matrix?.data_availability_proof || 'VERIFIED'} // MATCHED
                  </span>
                </div>
                {verificationResult.verification_matrix?.historic_payload && (
                  <span className="text-[9px] text-zinc-500 block truncate font-medium">Obj: {verificationResult.verification_matrix.historic_payload.objective}</span>
                )}
              </div>
            ) : (
              <span className="text-xs text-zinc-700 italic font-mono">No audit requested yet.</span>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Panel: Phase 2 Persistent Visual Audit Ledger Timeline */}
      <div className="border border-zinc-900 p-5 bg-black relative z-10">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500">// Persistent Block-Chain Audit Stream Timeline</h2>
          <span className="text-[10px] text-zinc-600 uppercase tracking-wider font-mono font-bold">Blocks Logged: {history.length}</span>
        </div>

        {history.length === 0 ? (
          <div className="text-xs text-zinc-700 italic border border-dashed border-zinc-900 p-12 text-center font-mono">
            Ledger stack empty. Execute a pipeline transaction above to generate the database chain matrix.
          </div>
        ) : (
          <div className="space-y-3 max-h-80 overflow-y-auto pr-2 scrollbar-none">
            {history.map((block) => {
              const rowRoot = block["0g_infrastructure_metrics"]?.["cryptographic_merkle_root"] || 
                              block.zg_infrastructure_metrics?.["cryptographic_merkle_root"] || 
                              block.merkle_root || 
                              block.state_hash;

              let nodeCount = 0;
              if (Array.isArray(block.nodes)) nodeCount = block.nodes.length;
              else if (typeof block.nodes === 'string') {
                try { nodeCount = JSON.parse(block.nodes).length; } catch { nodeCount = 0; }
              }

              return (
                <div 
                  key={block.state_id} 
                  onClick={() => {
                    setInspectHash(rowRoot || '');
                    setLogs(block);
                    if (rowRoot) setStorageHash(rowRoot);
                  }}
                  className="group border border-zinc-950 bg-zinc-950/20 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:border-zinc-700 hover:bg-black transition-all duration-100"
                >
                  <div className="space-y-1 flex-1 font-mono">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-bold text-zinc-400 tracking-wider uppercase bg-zinc-950 border border-zinc-900 px-1.5 py-0.5">
                        ID: {block.state_id}
                      </span>
                      <span className="text-xs text-zinc-400 font-medium line-clamp-1 group-hover:text-white transition-colors">
                        {block.objective}
                      </span>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5 text-[10px] text-zinc-600 font-mono pt-1">
                      <div className="truncate"><span className="text-zinc-700 font-bold">STATE HASH:</span> <span className="text-zinc-500 group-hover:text-emerald-500 transition-colors">{block.state_hash}</span></div>
                      <div className="truncate"><span className="text-zinc-700 font-bold">PARENT PTR:</span> <span className="text-zinc-500">{block.parent_hash}</span></div>
                    </div>
                  </div>

                  <div className="flex items-center md:flex-col justify-between md:items-end gap-2 shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-zinc-950">
                    <span className="text-[9px] bg-zinc-950 border border-zinc-900 px-2 py-0.5 text-zinc-500 font-bold tracking-wide">
                      {nodeCount} ACTIVE NODES
                    </span>
                    <span className="text-[9px] text-zinc-700 font-bold">
                      {block.timestamp ? new Date(block.timestamp * 1000).toLocaleTimeString() : '00:00:00'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}