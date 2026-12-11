import {
  collection, deleteDoc, doc, onSnapshot, query, setDoc, where,
  type CollectionReference, type DocumentData, type Query,
} from 'firebase/firestore';
import type { Collection, DataGateway, SingleDoc } from '../../application/ports';
import type { Settings } from '../../domain/types';
import { firebase } from './app';

// Estrutura no Firestore, tudo dentro do usuário:
//   users/{uid}/tasks/{id}      users/{uid}/subjects/{id}   users/{uid}/exams/{id}
//   users/{uid}/topics/{id}     users/{uid}/habits/{id}     users/{uid}/sessions/{id}
//   users/{uid}/weeks/{segunda} users/{uid}/meta/settings
// Um documento por item: duas pessoas ou dois aparelhos editando itens diferentes nunca se sobrescrevem.

/** Firestore recusa `undefined`. Remove essas chaves antes de salvar. */
function clean<T extends object>(value: T): DocumentData {
  return JSON.parse(JSON.stringify(value));
}

function makeCollection<T extends { id: string }>(ref: CollectionReference, q: Query = ref): Collection<T> {
  return {
    subscribe(onData, onError) {
      return onSnapshot(
        q,
        (snap) => onData({
          items: snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T),
          fromCache: snap.metadata.fromCache,
        }),
        onError,
      );
    },
    async save(item) {
      const { id, ...rest } = item;
      await setDoc(doc(ref, id), clean(rest));
    },
    async remove(id) {
      await deleteDoc(doc(ref, id));
    },
  };
}

export function createFirestoreGateway(uid: string): DataGateway {
  const { db } = firebase();
  const col = (name: string) => collection(db, 'users', uid, name);
  const settingsRef = doc(db, 'users', uid, 'meta', 'settings');

  const settings: SingleDoc<Settings> = {
    subscribe(onData, onError) {
      return onSnapshot(
        settingsRef,
        (s) => onData(s.exists() ? (s.data() as Settings) : null, s.metadata.fromCache),
        onError,
      );
    },
    save: (value) => setDoc(settingsRef, clean(value)),
  };

  return {
    tasks: makeCollection(col('tasks')),
    subjects: makeCollection(col('subjects')),
    exams: makeCollection(col('exams')),
    topics: makeCollection(col('topics')),
    habits: makeCollection(col('habits')),
    sessions: (from) => {
      const ref = col('sessions');
      return makeCollection(ref, query(ref, where('d', '>=', from)));
    },
    weeks: makeCollection(col('weeks')),
    settings,
  };
}
