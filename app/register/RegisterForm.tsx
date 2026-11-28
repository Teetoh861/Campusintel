// app/register/RegisterForm.tsx — Registration and in-memory confirmation handoff.
'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FormField, AUTH_SUBMIT } from '@/components/chrome/FormField'
import { btnAccent, btnBase, btnSm, cx } from '@/components/chrome/ui'
import { PasswordField } from '@/components/auth/PasswordField'
import { AuthFormLayout, authSecondaryNav } from '@/components/auth/AuthFormLayout'
import { useAuthSubmit } from '@/components/auth/useAuthSubmit'
import { ConfirmEmailForm } from '@/app/confirm-email/ConfirmEmailForm'
import { AUTH_API, AUTH_PATHS, EMAIL_MAX_LENGTH } from '@/lib/auth/constants'
import { registerSchema } from '@/lib/auth/schemas'

const formSchema = registerSchema.extend({ confirmation: z.string() }).refine(value => value.password === value.confirmation,
  { message: 'Passwords must match.', path: ['confirmation'] })

/** Keep only email in memory after registration; clear password fields immediately. `offer` is the free access line
 *  under the heading while it is offered; the code screen that follows leaves it out. */
export function RegisterForm({ next, offer = null }: { next: string; offer?: string | null }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof formSchema>>({ resolver: zodResolver(formSchema) })
  const { submit, pending, error, clearError } = useAuthSubmit()
  const [requestedEmail, setRequestedEmail] = useState<string | null>(null)
  const startOver = () => { reset({ email: '', password: '', confirmation: '' }); setRequestedEmail(null) }
  // Every accepted request reaches the same screen; only the verification endpoint judges the code.
  if (requestedEmail !== null) return <ConfirmEmailForm email={requestedEmail} next={next} onStartOver={startOver} />
  const create = handleSubmit(async values => {
    const result = await submit(AUTH_API.register, { email: values.email, password: values.password })
    if (result) { reset(); setRequestedEmail(values.email) }
  })
  // Every attempt, valid or not, clears the last message.
  return <form method="post" noValidate onSubmit={event => { clearError(); return create(event) }}>
    {offer && <p className="text-balance mb-4 text-[15px] font-semibold leading-snug text-student-primary" data-free-access="sign-up">{offer}</p>}
    <AuthFormLayout
      fields={<>
        <FormField id="email" label="Email" type="email" autoComplete="email" maxLength={EMAIL_MAX_LENGTH} {...register('email')} error={errors.email?.message} disabled={pending} />
    <PasswordField id="password" label="Password" autoComplete="new-password" help="At least 8 characters." helpBelow {...register('password')} error={errors.password?.message} disabled={pending} />
    <PasswordField id="confirmation" label="Confirm password" autoComplete="new-password" {...register('confirmation')} error={errors.confirmation?.message} disabled={pending} />
      </>}
      feedback={{ message: error, tone: 'error' }}
      primaryAction={<button disabled={pending} className={cx(btnBase, btnSm, btnAccent, AUTH_SUBMIT)}>{pending ? 'Creating account…' : 'Create account'}</button>}
      secondaryActions={<>
        <Link href={AUTH_PATHS.login} className={authSecondaryNav}>Already have an account? Sign in</Link>
      </>}
    />
  </form>
}
