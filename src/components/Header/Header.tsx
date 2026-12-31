/**
 * @file Header — sticky brand header with nav, phone, call + configurator CTAs,
 * and a mobile drawer. The configurator is intentionally a button, not a nav
 * link (per spec).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { COMPANY, NAV_LINKS } from '../../data/site';
import { useCallModal } from '../CallModal/CallModalProvider';
import { ArrowUpRight, CloseIcon, MenuIcon, PhoneIcon } from '../icons';
import { Logo } from './Logo';
import styles from './Header.module.css';

/**
 * The site header.
 * @returns The header element.
 */
export function Header(): JSX.Element {
  const { open } = useCallModal();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the drawer on navigation.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.classList.toggle('modal-open', menuOpen);
    return () => document.body.classList.remove('modal-open');
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuButtonRef.current?.contains(target) || drawerRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  return (
    <>
      <header
        className={`${styles.header} ${scrolled ? styles.scrolled : ''} ${menuOpen ? styles.menuOpen : ''}`}
      >
        <div className={`container container--wide ${styles.inner}`}>
          <Link to="/" className={styles.brand} aria-label="STROY-BALKON, на главную">
            <Logo />
            <span className={styles.mobileBrandText} aria-hidden="true">
              <span>Балконы под ключ</span>
              <span>Москва и область</span>
            </span>
          </Link>

          <nav className={styles.nav} aria-label="Основная навигация">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className={styles.actions}>
            <a href={COMPANY.phonePrimary.href} className={styles.phone}>
              <PhoneIcon size={17} />
              <span>{COMPANY.phonePrimary.display}</span>
            </a>
            <Link to="/configurator" className={styles.configBtn}>
              Конфигуратор
              <ArrowUpRight size={16} />
            </Link>
            <button className={`btn btn--primary ${styles.callBtn}`} onClick={() => open()} type="button">
              Заказать звонок
            </button>
            <a
              href={COMPANY.phonePrimary.href}
              className={styles.mobileCall}
              aria-label={`Позвонить ${COMPANY.phonePrimary.display}`}
            >
              <PhoneIcon size={19} />
            </a>
            <button
              ref={menuButtonRef}
              className={styles.burger}
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              type="button"
            >
              <span className={styles.menuIcon} aria-hidden="true">{menuOpen ? <CloseIcon /> : <MenuIcon />}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer — only mounted while open, so it adds no page width. */}
      {menuOpen ? (
        <>
          <div className={styles.scrim} aria-hidden="true" />
          <div className={styles.drawer} id="mobile-menu" ref={drawerRef}>
            <div className={styles.drawerHeading}>Навигация <span>STROY-BALKON</span></div>
            <nav className={styles.drawerNav} aria-label="Мобильная навигация">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `${styles.drawerLink} ${isActive ? styles.drawerLinkActive : ''}`
                  }
                  onClick={() => setMenuOpen(false)}
                >
                  {link.label}
                  <ArrowUpRight size={16} />
                </NavLink>
              ))}
              <Link to="/configurator" className={styles.drawerConfig} onClick={() => setMenuOpen(false)}>
                Открыть конфигуратор <ArrowUpRight size={16} />
              </Link>
            </nav>
            <div className={styles.drawerFoot}>
              <span className={styles.drawerFootLabel}>Свяжитесь с нами</span>
              <a href={COMPANY.phonePrimary.href} className={styles.drawerPhone}>
                <PhoneIcon size={18} /> {COMPANY.phonePrimary.display}
              </a>
              <button
                className={`btn btn--primary ${styles.drawerCall}`}
                onClick={() => {
                  setMenuOpen(false);
                  open();
                }}
                type="button"
              >
                Заказать звонок
              </button>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
