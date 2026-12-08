import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? 'nav-item nav-item-active' : 'nav-item';
}

/** The sidebar, top bar and page frame shared by every page. */
export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a aria-label="Finance Management home" className="brand" href="/">
          <span className="brand-mark">f.</span>
          <span className="brand-name">fin<span>well</span></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav aria-label="Main navigation" className="side-nav">
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">◫</span>Overview</span>
          <NavLink className={navClass} end to="/"><span className="nav-icon">↗</span>Income</NavLink>
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">↘</span>Expenses</span>
          <NavLink className={navClass} to="/invoices"><span className="nav-icon">▧</span>Invoices</NavLink>
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">▤</span>Reports</span>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tip-spark">✳</span>
            <strong>Small steps add up.</strong>
            <span>Keep your money story in one place.</span>
          </div>
          <div className="profile">
            <span className="avatar">Y</span>
            <span><strong>Your workspace</strong><small>Personal account</small></span>
            <span className="profile-menu">···</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{title}</strong></div>
          <div className="topbar-right">
            <span aria-label="Profile" className="avatar avatar-small">Y</span>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
