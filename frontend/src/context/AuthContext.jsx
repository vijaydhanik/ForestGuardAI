import { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Firestore me user ka profile banata / sync karta hai (users/{uid})
async function ensureUserDoc(u) {
  const ref = doc(db, 'users', u.uid);
  const snap = await getDoc(ref);
  const providers = u.providerData.map((p) => p.providerId);

  if (!snap.exists()) {
    await setDoc(ref, {
      uid: u.uid,
      name: u.displayName || '',
      email: u.email,
      photoURL: u.photoURL || null,
      providers,
      createdAt: serverTimestamp(),
    });
  } else {
    const data = snap.data();
    const patch = { providers };
    if (!data.photoURL && u.photoURL) patch.photoURL = u.photoURL;
    if (!data.name && u.displayName) patch.name = u.displayName;
    await updateDoc(ref, patch);
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [, setTick] = useState(0); // user.reload() ke baad re-render force karne ke liye

  useEffect(() => {
    let unsubProfile = () => {};
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      unsubProfile();
      setUser(u);
      if (u) {
        // Sirf isi uid ka document sunna -> data isolation
        unsubProfile = onSnapshot(
          doc(db, 'users', u.uid),
          (snap) => setProfile(snap.exists() ? snap.data() : null),
          () => setProfile(null)
        );
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => {
      unsubAuth();
      unsubProfile();
    };
  }, []);

  const refreshUser = async () => {
    if (!auth.currentUser) return null;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true); // fresh token (email_verified claim ke liye)
    setUser(auth.currentUser);
    setTick((t) => t + 1);
    return auth.currentUser;
  };

  const signup = async ({ name, email, password }) => {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: name.trim() });
    await ensureUserDoc(cred.user);
    await sendEmailVerification(cred.user);
    return cred.user;
  };

  const login = async ({ email, password, remember }) => {
    await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  };

  const loginWithGoogle = async () => {
    await setPersistence(auth, browserLocalPersistence);
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserDoc(cred.user); // Google name, email, photo save
    return cred.user;
  };

  // Existing email/password user ke account me Google link karna (no duplicate account)
  const linkGoogle = async () => {
    const cred = await linkWithPopup(auth.currentUser, googleProvider);
    await ensureUserDoc(cred.user);
    setUser(auth.currentUser);
    setTick((t) => t + 1);
  };

  const resendVerification = () => sendEmailVerification(auth.currentUser);
  const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());

  const updateName = async (name) => {
    await updateProfile(auth.currentUser, { displayName: name.trim() });
    await updateDoc(doc(db, 'users', auth.currentUser.uid), { name: name.trim() });
    setTick((t) => t + 1);
  };

  const logout = async () => {
    await signOut(auth); // token + session clear
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signup,
        login,
        loginWithGoogle,
        linkGoogle,
        resendVerification,
        resetPassword,
        updateName,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
