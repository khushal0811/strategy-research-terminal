import { redirect } from 'next/navigation'

// Sign-up happens through the providers on the login page, so this route just forwards.
export default function RegisterPage() {
  redirect('/login')
}
