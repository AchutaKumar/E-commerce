import { useEffect } from 'react';

export const usePageTitle = (title, description) => {
  useEffect(() => {
    document.title = title ? `${title} — LoyalKart` : 'LoyalKart — Curated Essentials & Everyday Living';

    if (description) {
      let meta = document.querySelector('meta[name="description"]');
      if (meta) {
        meta.setAttribute('content', description);
      }
    }
  }, [title, description]);
};

