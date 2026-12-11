import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import type { AuthService } from '../../application/ports';
import { firebase } from './app';

// Não existe cadastro pelo app: as contas são criadas no console do Firebase (ver README).

export function createFirebaseAuth(): AuthService {
  const { auth } = firebase();
  return {
    onChange(cb) {
      return onAuthStateChanged(auth, (u) =>
        cb(u ? { uid: u.uid, email: u.email ?? '', name: u.displayName || (u.email ?? '').split('@')[0] } : null),
      );
    },
    async signIn(email, password) {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } catch (e) {
        throw new Error(authMessage(e));
      }
    },
    async sendReset(email) {
      try {
        await sendPasswordResetEmail(auth, email.trim());
      } catch (e) {
        throw new Error(authMessage(e));
      }
    },
    signOut: () => signOut(auth),
  };
}

function authMessage(e: unknown): string {
  const code = e instanceof FirebaseError ? e.code : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha não conferem.';
    case 'auth/invalid-email':
      return 'Esse e-mail não está num formato válido.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Espere alguns minutos ou redefina a senha.';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet.';
    case 'auth/missing-email':
      return 'Digite seu e-mail primeiro.';
    default:
      return 'Não foi possível entrar agora. Tente de novo.';
  }
}
