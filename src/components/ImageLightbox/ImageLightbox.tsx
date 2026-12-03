import { useEffect, useRef } from 'react';
import styles from './ImageLightbox.module.css';

interface ImageLightboxProps {
  readonly src: string;
  readonly alt?: string;
  readonly onClose: () => void;
}

export function ImageLightbox({ src, alt = '', onClose }: ImageLightboxProps): JSX.Element {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    document.body.classList.add('modal-open');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('modal-open');
    };
  }, [onClose]);

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.widget} role="dialog" aria-modal="true" aria-label="Просмотр фотографии">
        <button
          ref={closeRef}
          className={styles.close}
          type="button"
          onClick={onClose}
          aria-label="Закрыть фотографию"
        >
          <span aria-hidden="true">&times;</span>
        </button>
        <img className={styles.image} src={src} alt={alt} />
      </div>
    </div>
  );
}
