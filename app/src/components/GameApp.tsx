import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { Contract, ethers } from 'ethers';
import { createPublicClient, http, isAddress, zeroHash, type Hex } from 'viem';
import { sepolia } from 'viem/chains';

import { Header } from './Header';
import { PLAYER_NFT_ABI, PLAYER_NFT_ADDRESS, PLAYER_NFT_CHAIN_ID } from '../config/contracts';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { useEthersSigner } from '../hooks/useEthersSigner';

import '../styles/GameApp.css';

type PlayerToken = {
  tokenId: bigint;
  encryptedAttack: Hex;
};

const sepoliaPublicClient = createPublicClient({
  chain: sepolia,
  transport: http(),
});

function shortHex(value: string, start = 10, end = 6) {
  if (value.length <= start + end) return value;
  return `${value.slice(0, start)}...${value.slice(-end)}`;
}

function createPlayerNftWriteContract(signer: ethers.Signer) {
  return new Contract(PLAYER_NFT_ADDRESS, PLAYER_NFT_ABI, signer);
}

export function GameApp() {
  const { address, isConnected } = useAccount();
  const connectedChainId = useChainId();
  const signerPromise = useEthersSigner();
  const { instance: zamaInstance, isLoading: isZamaLoading, error: zamaError } = useZamaInstance();

  const [tokens, setTokens] = useState<PlayerToken[]>([]);
  const [encryptedGold, setEncryptedGold] = useState<Hex>(zeroHash);
  const [encryptedLastReward, setEncryptedLastReward] = useState<Hex>(zeroHash);

  const [decryptedAttackByTokenId, setDecryptedAttackByTokenId] = useState<Record<string, string>>({});
  const [decryptedGold, setDecryptedGold] = useState<string | null>(null);
  const [decryptedLastReward, setDecryptedLastReward] = useState<string | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMinting, setIsMinting] = useState(false);
  const [attackingTokenId, setAttackingTokenId] = useState<string | null>(null);
  const [decryptingKey, setDecryptingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isContractConfigured = useMemo(() => isAddress(PLAYER_NFT_ADDRESS) && PLAYER_NFT_ADDRESS !== ethers.ZeroAddress, []);

  const isOnSepolia = connectedChainId === PLAYER_NFT_CHAIN_ID;

  const refresh = useCallback(async () => {
    if (!address) return;
    if (!isContractConfigured) return;

    setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const balance = (await sepoliaPublicClient.readContract({
        address: PLAYER_NFT_ADDRESS,
        abi: PLAYER_NFT_ABI,
        functionName: 'balanceOf',
        args: [address],
      })) as bigint;

      const tokenIds: bigint[] = [];
      for (let i = 0n; i < balance; i++) {
        const tokenId = (await sepoliaPublicClient.readContract({
          address: PLAYER_NFT_ADDRESS,
          abi: PLAYER_NFT_ABI,
          functionName: 'tokenOfOwnerByIndex',
          args: [address, i],
        })) as bigint;
        tokenIds.push(tokenId);
      }

      const tokensWithAttack = await Promise.all(
        tokenIds.map(async (tokenId) => {
          const encryptedAttack = (await sepoliaPublicClient.readContract({
            address: PLAYER_NFT_ADDRESS,
            abi: PLAYER_NFT_ABI,
            functionName: 'getEncryptedAttack',
            args: [tokenId],
          })) as Hex;
          return { tokenId, encryptedAttack };
        }),
      );

      const gold = (await sepoliaPublicClient.readContract({
        address: PLAYER_NFT_ADDRESS,
        abi: PLAYER_NFT_ABI,
        functionName: 'getEncryptedGold',
        args: [address],
      })) as Hex;

      const lastReward = (await sepoliaPublicClient.readContract({
        address: PLAYER_NFT_ADDRESS,
        abi: PLAYER_NFT_ABI,
        functionName: 'getEncryptedLastGoldReward',
        args: [address],
      })) as Hex;

      setTokens(tokensWithAttack);
      setEncryptedGold(gold);
      setEncryptedLastReward(lastReward);
    } catch (e) {
      console.error(e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to read on-chain data');
    } finally {
      setIsRefreshing(false);
    }
  }, [address, isContractConfigured]);

  useEffect(() => {
    setDecryptedAttackByTokenId({});
    setDecryptedGold(null);
    setDecryptedLastReward(null);
    if (!address || !isContractConfigured) return;
    void refresh();
  }, [address, isContractConfigured, refresh]);

  const decryptHandles = useCallback(
    async (handles: Hex[]) => {
      if (!zamaInstance || !address || !signerPromise) {
        throw new Error('Wallet or encryption service not ready');
      }

      const resolvedSigner = await signerPromise;
      if (!resolvedSigner) {
        throw new Error('Signer not available');
      }

      const handleContractPairs = handles.map((handle) => ({
        handle,
        contractAddress: PLAYER_NFT_ADDRESS,
      }));

      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [PLAYER_NFT_ADDRESS];

      const keypair = zamaInstance.generateKeypair();
      const eip712 = zamaInstance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);
      const signature = await resolvedSigner.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      return zamaInstance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      ) as Promise<Record<string, string>>;
    },
    [address, signerPromise, zamaInstance],
  );

  const decryptAttack = useCallback(
    async (tokenId: bigint, handle: Hex) => {
      if (handle === zeroHash) {
        setDecryptedAttackByTokenId((prev) => ({ ...prev, [tokenId.toString()]: '0' }));
        return;
      }

      const key = `attack:${tokenId.toString()}`;
      setDecryptingKey(key);
      setErrorMessage(null);
      try {
        const result = await decryptHandles([handle]);
        setDecryptedAttackByTokenId((prev) => ({ ...prev, [tokenId.toString()]: result[handle] ?? '0' }));
      } catch (e) {
        console.error(e);
        setErrorMessage(e instanceof Error ? e.message : 'Failed to decrypt');
      } finally {
        setDecryptingKey(null);
      }
    },
    [decryptHandles],
  );

  const decryptGoldBalance = useCallback(async () => {
    if (encryptedGold === zeroHash) {
      setDecryptedGold('0');
      return;
    }

    setDecryptingKey('gold');
    setErrorMessage(null);
    try {
      const result = await decryptHandles([encryptedGold]);
      setDecryptedGold(result[encryptedGold] ?? '0');
    } catch (e) {
      console.error(e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to decrypt');
    } finally {
      setDecryptingKey(null);
    }
  }, [decryptHandles, encryptedGold]);

  const decryptLastMonsterReward = useCallback(async () => {
    if (encryptedLastReward === zeroHash) {
      setDecryptedLastReward('0');
      return;
    }

    setDecryptingKey('reward');
    setErrorMessage(null);
    try {
      const result = await decryptHandles([encryptedLastReward]);
      setDecryptedLastReward(result[encryptedLastReward] ?? '0');
    } catch (e) {
      console.error(e);
      setErrorMessage(e instanceof Error ? e.message : 'Failed to decrypt');
    } finally {
      setDecryptingKey(null);
    }
  }, [decryptHandles, encryptedLastReward]);

  const mint = useCallback(async () => {
    if (!signerPromise) return;
    if (!isContractConfigured) return;

    setIsMinting(true);
    setErrorMessage(null);
    try {
      const signer = await signerPromise;
      if (!signer) throw new Error('Signer not available');

      const contract = createPlayerNftWriteContract(signer);
      const tx = await contract.mint();
      await tx.wait();
      await refresh();
    } catch (e) {
      console.error(e);
      setErrorMessage(e instanceof Error ? e.message : 'Mint failed');
    } finally {
      setIsMinting(false);
    }
  }, [isContractConfigured, refresh, signerPromise]);

  const attackMonster = useCallback(
    async (tokenId: bigint) => {
      if (!signerPromise) return;
      if (!isContractConfigured) return;

      const tokenKey = tokenId.toString();
      setAttackingTokenId(tokenKey);
      setErrorMessage(null);
      try {
        const signer = await signerPromise;
        if (!signer) throw new Error('Signer not available');

        const contract = createPlayerNftWriteContract(signer);
        const tx = await contract.attackMonster(tokenId);
        await tx.wait();
        await refresh();
      } catch (e) {
        console.error(e);
        setErrorMessage(e instanceof Error ? e.message : 'Attack failed');
      } finally {
        setAttackingTokenId(null);
      }
    },
    [isContractConfigured, refresh, signerPromise],
  );

  return (
    <div className="game-app">
      <Header />
      <main className="main-content">
        {!isConnected && (
          <div className="card">
            <h2 className="card-title">Connect Wallet</h2>
            <p className="muted">Connect a wallet on Sepolia to mint a Player NFT and play.</p>
          </div>
        )}

        {isConnected && !isOnSepolia && (
          <div className="card warning">
            <h2 className="card-title">Wrong Network</h2>
            <p className="muted">Switch your wallet network to Sepolia (chainId {PLAYER_NFT_CHAIN_ID}).</p>
          </div>
        )}

        {isConnected && isOnSepolia && !isContractConfigured && (
          <div className="card warning">
            <h2 className="card-title">Contract Not Configured</h2>
            <p className="muted">
              Deploy to Sepolia and run <code>node scripts/syncFrontendPlayerNFT.js</code> to generate{' '}
              <code>app/src/config/contracts.ts</code>.
            </p>
          </div>
        )}

        {isConnected && isOnSepolia && isContractConfigured && (
          <>
            <div className="card">
              <div className="card-row">
                <div>
                  <h2 className="card-title">Mint PlayerNFT</h2>
                  <p className="muted">Each token gets a random encrypted attack stat (1-100).</p>
                </div>
                <button className="button primary" onClick={mint} disabled={isMinting || isRefreshing}>
                  {isMinting ? 'Minting...' : 'Mint'}
                </button>
              </div>
              <div className="muted small">
                Contract: <code>{PLAYER_NFT_ADDRESS}</code>
              </div>
            </div>

            <div className="card">
              <div className="card-row">
                <div>
                  <h2 className="card-title">Gold</h2>
                  <p className="muted">Your balance and rewards are encrypted on-chain.</p>
                </div>
                <button className="button" onClick={refresh} disabled={isRefreshing}>
                  {isRefreshing ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>

              <div className="grid">
                <div className="kv">
                  <div className="kv-label">Encrypted Balance</div>
                  <div className="kv-value">
                    <code>{shortHex(encryptedGold)}</code>
                  </div>
                  <div className="kv-actions">
                    <button className="button" onClick={decryptGoldBalance} disabled={decryptingKey === 'gold' || isZamaLoading}>
                      {decryptingKey === 'gold' ? 'Decrypting...' : 'Decrypt'}
                    </button>
                    {decryptedGold !== null && <div className="pill">Gold: {decryptedGold}</div>}
                  </div>
                </div>

                <div className="kv">
                  <div className="kv-label">Encrypted Last Reward</div>
                  <div className="kv-value">
                    <code>{shortHex(encryptedLastReward)}</code>
                  </div>
                  <div className="kv-actions">
                    <button
                      className="button"
                      onClick={decryptLastMonsterReward}
                      disabled={decryptingKey === 'reward' || isZamaLoading}
                    >
                      {decryptingKey === 'reward' ? 'Decrypting...' : 'Decrypt'}
                    </button>
                    {decryptedLastReward !== null && <div className="pill">Reward: {decryptedLastReward}</div>}
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <h2 className="card-title">My PlayerNFTs</h2>
              <p className="muted">Decrypt your attack stat, then attack a monster to earn encrypted gold.</p>

              {tokens.length === 0 ? (
                <div className="empty">No tokens yet. Mint one to start playing.</div>
              ) : (
                <div className="token-list">
                  {tokens.map((t) => {
                    const idKey = t.tokenId.toString();
                    const decryptedAttack = decryptedAttackByTokenId[idKey];
                    const isAttacking = attackingTokenId === idKey;
                    const isDecrypting = decryptingKey === `attack:${idKey}`;

                    return (
                      <div key={idKey} className="token-card">
                        <div className="token-top">
                          <div className="token-title">Token #{idKey}</div>
                          <button className="button danger" onClick={() => attackMonster(t.tokenId)} disabled={isAttacking || isRefreshing}>
                            {isAttacking ? 'Attacking...' : 'Attack Monster'}
                          </button>
                        </div>

                        <div className="kv">
                          <div className="kv-label">Encrypted Attack</div>
                          <div className="kv-value">
                            <code>{shortHex(t.encryptedAttack)}</code>
                          </div>
                          <div className="kv-actions">
                            <button
                              className="button"
                              onClick={() => decryptAttack(t.tokenId, t.encryptedAttack)}
                              disabled={isDecrypting || isZamaLoading}
                            >
                              {isDecrypting ? 'Decrypting...' : 'Decrypt'}
                            </button>
                            {decryptedAttack !== undefined && <div className="pill">Attack: {decryptedAttack}</div>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {zamaError && (
          <div className="card warning">
            <h2 className="card-title">Encryption Service Error</h2>
            <p className="muted">{zamaError}</p>
          </div>
        )}

        {errorMessage && (
          <div className="card warning">
            <h2 className="card-title">Error</h2>
            <p className="muted">{errorMessage}</p>
          </div>
        )}
      </main>
    </div>
  );
}

