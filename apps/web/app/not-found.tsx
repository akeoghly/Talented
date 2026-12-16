import Link from 'next/link';
import { Nav } from './chrome';

export default function NotFound() {
  return (
    <>
      <Nav />
      <main className="page">
        <h1>Nothing here</h1>
        <p className="muted">That casting may have been removed. <Link href="/">See what’s open now</Link>.</p>
      </main>
    </>
  );
}
