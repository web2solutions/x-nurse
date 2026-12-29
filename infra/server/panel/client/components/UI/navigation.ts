import { useEffect, useState } from 'react';
import EvidenceLocation, { type EvidenceTarget } from '../../../evidence.ts';

/** 040/FR-022: URL state survives refresh and never requires the former list object. */
export default function useInvestigation() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return {
    hash,
    target: EvidenceLocation.fromHash(hash),
    mode: EvidenceLocation.mode(hash),
    open: (target: EvidenceTarget) => {
      window.location.hash = EvidenceLocation.open(window.location.hash, target);
    },
    close: () => {
      window.location.hash = EvidenceLocation.close(window.location.hash);
    },
    expand: () => {
      window.location.hash = EvidenceLocation.present(window.location.hash, 'full');
    },
    collapse: () => {
      window.location.hash = EvidenceLocation.present(window.location.hash, 'summary');
    },
  };
}

export { useInvestigation };
