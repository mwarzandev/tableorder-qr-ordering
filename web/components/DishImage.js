'use client';
import { useState } from 'react';

// Dish photo with a friendly placeholder if there is no photo or it fails to load
export default function DishImage({ src, alt, className = '' }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className={`flex items-center justify-center bg-brand-50 text-3xl ${className}`} aria-hidden="true">🍲</div>;
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`bg-brand-50 object-cover ${className}`} />;
}
