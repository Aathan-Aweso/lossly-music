import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';

const navItem = ({ isActive }) =>
  [
    'relative rounded-lg px-3 py-1.5 text-sm font-medium transition duration-200',
    isActive ? 'text-ink' : 'text-muted hover:text-ink',
  ].join(' ');

const Navbar = () => (
  <header className="glass sticky top-0 z-40 border-x-0 border-t-0">
    <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 md:px-8">
      <Link to="/" className="group flex items-center gap-3">
        {/* Stylised level meter — reads as audio equipment rather than a logo. */}
        <span className="flex h-8 items-end gap-[3px]" aria-hidden="true">
          <span className="h-3 w-[3px] rounded-full bg-primary-400/60 transition-all duration-300 group-hover:h-5" />
          <span className="h-6 w-[3px] rounded-full bg-primary-400 transition-all duration-300 group-hover:h-8" />
          <span className="h-4 w-[3px] rounded-full bg-primary-400/60 transition-all duration-300 group-hover:h-2" />
          <span className="h-7 w-[3px] rounded-full bg-hires-400/70 transition-all duration-300 group-hover:h-4" />
        </span>
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-tight text-ink">Lossly</span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-faint">
            Bit-perfect audio
          </span>
        </span>
      </Link>

      <nav className="flex items-center gap-1">
        <NavLink to="/" end className={navItem}>
          Library
        </NavLink>
        <NavLink to="/explore" className={navItem}>
          Explore
        </NavLink>
        <NavLink to="/search" className={navItem}>
          Search
        </NavLink>

        <span className="mx-2 hidden items-center gap-1.5 rounded-full border border-primary-400/25 bg-primary-400/10 px-2.5 py-1 lg:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-primary-400 shadow-glow" />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary-500 dark:text-primary-300">
            Lossless
          </span>
        </span>

        <ThemeToggle />
      </nav>
    </div>
  </header>
);

export default Navbar;
