/**
 * @file Logo — fixed brand assets from the original STROY-BALKON website.
 */
import { BRANDING } from '../../data/branding';
import styles from './Logo.module.css';

interface LogoProps {
  /** Render light text for use on dark backgrounds. */
  readonly onDark?: boolean;
  readonly compact?: boolean;
}

/**
 * The brand logo.
 * @returns The logo element.
 */
export function Logo({ onDark = false, compact = false }: LogoProps): JSX.Element {
  return (
    <span className={`${styles.logo} ${onDark ? styles.onDark : ''}`}>
      <img
        className={compact ? styles.compactMark : styles.logoImage}
        src={compact ? BRANDING.logoMark : BRANDING.logo}
        alt={compact ? '' : BRANDING.name}
        aria-hidden={compact || undefined}
      />
    </span>
  );
}
