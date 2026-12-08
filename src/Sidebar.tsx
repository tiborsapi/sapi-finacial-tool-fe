import { Link } from 'react-router-dom';
import { EXPENSE, INCOME } from './kinds';

export const IMPORT_ROUTE = '/import';

/** Navigation shared by every page. `active` marks the current page. */
export function Sidebar({ active }: { active: 'income' | 'expense' | 'import' }) {
  const item = (name: typeof active) => ({
    'aria-current': active === name ? ('page' as const) : undefined,
    className: `nav-item${active === name ? ' nav-item-active' : ''}`,
  });
  return (
    <aside className="sidebar">
      <a aria-label="Finance Management home" className="brand" href="/">
        <span className="brand-mark">f.</span>
        <span className="brand-name">fin<span>well</span></span>
      </a>
      <div className="workspace-label">WORKSPACE</div>
      <nav aria-label="Main navigation" className="side-nav">
        <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">◫</span>Overview</span>
        <Link {...item('income')} to={INCOME.route}><span className="nav-icon">↗</span>Income</Link>
        <Link {...item('expense')} to={EXPENSE.route}><span className="nav-icon">↘</span>Expenses</Link>
        <Link {...item('import')} to={IMPORT_ROUTE}><span className="nav-icon">⇪</span>Bank import</Link>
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
  );
}
