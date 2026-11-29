// Firebase error codes -> clear, specific messages
export function getAuthErrorMessage(error) {
  switch (error?.code) {
    case 'auth/user-not-found':
      return 'User not found. Please sign up first.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again.';
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      // Firebase "Email enumeration protection" ON ho to yahi code aata hai
      return 'Incorrect email or password. If you are new, please sign up first.';
    case 'auth/email-already-in-use':
      return 'Email already in use. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use a stronger password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Allow popups and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email. Sign in with your password, then connect Google from Profile.';
    case 'auth/credential-already-in-use':
    case 'auth/provider-already-linked':
      return 'This Google account is already connected to another user.';
    case 'auth/expired-action-code':
      return 'This link has expired. Please request a new one.';
    case 'auth/invalid-action-code':
      return 'This link is invalid or already used. Please request a new one.';
    case 'auth/requires-recent-login':
      return 'Please log in again to perform this action.';
    case 'permission-denied':
      return 'You do not have permission to do that.';
    default:
      return error?.message || 'Something went wrong. Please try again.';
  }
}
