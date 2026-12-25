import { User } from 'firebase/auth';
import { writeBatch, doc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { Tweet } from '../types';

/** Writes tweets to users/{uid}/tweets in Firestore-sized batches. Firestore rejects `undefined`.
 * merge keeps fields already in the cloud, such as stars. */
export const uploadTweets = async (user: User, tweets: Tweet[]) => {
  if (!db || tweets.length === 0) return;
  const chunkSize = 450;
  for (let i = 0; i < tweets.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const tweet of tweets.slice(i, i + chunkSize)) {
      batch.set(doc(db, `users/${user.uid}/tweets`, tweet.id), JSON.parse(JSON.stringify(tweet)), { merge: true });
    }
    await batch.commit();
  }
};
