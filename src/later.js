// Finishes work after the reply is sent. On Vercel a function can pause as soon as it replies, so it has to be told to wait.
import { waitUntil } from '@vercel/functions';
export function later(promise) {
  const safe = Promise.resolve(promise).catch(err => console.error(err));
  waitUntil(safe);
}
