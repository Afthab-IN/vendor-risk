import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="notice">
      <p className="kicker">Page not found</p>
      <h1 className="page-title">This page is not in the register</h1>
      <p className="deck">The address may be mistyped, or the page was moved.</p>
      <p>
        <Link to="/">Back to the front page</Link>
      </p>
    </div>
  );
}
