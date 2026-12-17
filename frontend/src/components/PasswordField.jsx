import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordField(props) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className="input-base pr-12" />
      <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible(!visible)}
        className="absolute inset-y-0 right-0 w-11 grid place-items-center text-gray-500 hover:text-teal-800 rounded-lg">
        <Icon size={17} />
      </button>
    </div>
  )
}
