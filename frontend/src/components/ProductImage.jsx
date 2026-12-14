import { useState } from 'react';
import { Package } from 'lucide-react';
import { apiUrl } from '../utils/api';

const ProductImage = ({ src, alt, className = '', fallbackLabel = 'No Image', eager = false }) => {
  const [failedSrc, setFailedSrc] = useState(null);
  const failed = Boolean(src) && failedSrc === src;

  if (!src || failed) {
    return (
      <div className="image-fallback-box" role="img" aria-label={alt || fallbackLabel}>
        <Package size={24} strokeWidth={1.6} aria-hidden="true" />
        <span>{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={apiUrl(src)}
      alt={alt}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setFailedSrc(src)}
    />
  );
};

export default ProductImage;
