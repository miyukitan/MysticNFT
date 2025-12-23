import { createConfig, createStorage, http } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { sepolia } from 'wagmi/chains';

const memoryStorage = (() => {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
})();

export const config = createConfig({
  chains: [sepolia],
  ssr: false,
  connectors: [injected()],
  storage: createStorage({ storage: memoryStorage }),
  transports: {
    [sepolia.id]: http(),
  },
});
