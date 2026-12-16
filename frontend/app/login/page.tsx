import { redirect } from 'next/navigation'

// Sign-in now lives on the home page. This route stays so old links and bookmarks still work.
export default function LoginPage() {
  redirect('/')
}
