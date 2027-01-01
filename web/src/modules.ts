import { BookOpen, Dumbbell, ListTodo, Utensils, Wallet, type LucideIcon } from 'lucide-react'

export interface LogRecord {
  id: string
  title: string
  detail: string
  date: string
}
export interface Module {
  id: 'study' | 'money' | 'fitness' | 'tasks' | 'food'
  label: string
  icon: LucideIcon
}

export const MODULES: Module[] = [
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'fitness', label: 'Fitness', icon: Dumbbell },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'food', label: 'Food', icon: Utensils },
]
