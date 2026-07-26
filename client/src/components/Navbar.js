import React from 'react';
import { Link, NavLink } from 'react-router-dom';

const navItem = ({ isActive }) =>
  [
    'relative rounded-lg px-3 py-1.5 text-sm font-medium transition duration-200',
    isActive ? 'text-white' : 'text-gray-400 hover:text-white',
  ].join(' ');

const Navbar = () => (
  <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-gray-950/70 backdrop-blur-xl">
    <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 md:px-8">
      <Link to="/" className="group flex items-center gap-3">
        {/* Stylised level meter — reads as audio equipment rather than a logo. */}
        <span className="flex h-8 items-end gap-[3px]" aria-hidden="true">
          <span className="h-3 w-[3px] rounded-full bg-primary-500/60 transition-all duration-300 group-hover:h-5" />
          <span className="h-6 w-[3px] rounded-full bg-primary-400 transition-all duration-300 group-hover:h-8" />
          <span className="h-4 w-[3px] rounded-full bg-primary-500/60 transition-all duration-300 group-hover:h-2" />
          <span className="h-7 w-[3px] rounded-full bg-hires-400/70 transition-all duration-300 group-hover:h-4" />
        </span>
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-tight text-white">
            Lossly
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-gray-500">
            Bit-perfect audio
          </span>
        </span>
      </Link>

      <nav className="flex items-center gap-1">
        <NavLink to="/" end className={navItem}>
          Library
        </NavLink>
        <NavLink to="/search" className={navItem}>
          Search
        </NavLink>
        <span className="ml-2 hidden items-center gap-1.5 rounded-full border border-primary-500/25 bg-primary-500/10 px-2.5 py-1 sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-primary-400 shadow-glow" />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary-300">
            Lossless
          </span>
        </span>
      </nav>
    </div>
  </header>
);

export default Navbar;
