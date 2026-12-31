/** What happens to an entry when the one it refers to is not there: it stays without the link, or it is left out. */
type Without = 'unlink' | 'leave out'
export interface Table {
  name: string
  area: Area
  refs?: Record<string, [table: string, without: Without]>
  /** Columns that may exist only once for a user. Such an entry counts as the same one, even if its id differs. */
  once?: string[]
}
export const AREAS = { study: 'Study', tuition: 'Tuition', money: 'Money', fitness: 'Fitness', food: 'Food', tasks: 'Tasks', goals: 'Goals', islamic: 'Islamic', other: 'Other entries' }
export type Area = keyof typeof AREAS

const out = 'leave out'
const un = 'unlink'
/** Everything a backup holds. Tables come after the ones they refer to, the same as in the database function. */
export const TABLES: Table[] = [
  { name: 'subjects', area: 'study' },
  { name: 'chapters', area: 'study', refs: { subject_id: ['subjects', out] } },
  { name: 'study_topics', area: 'study', refs: { chapter_id: ['chapters', out] } },
  { name: 'exams', area: 'study', refs: { subject_id: ['subjects', un] } },
  { name: 'exam_chapters', area: 'study', refs: { exam_id: ['exams', out], chapter_id: ['chapters', out] }, once: ['exam_id', 'chapter_id'] },
  { name: 'study_plans', area: 'study', refs: { subject_id: ['subjects', un], chapter_id: ['chapters', un], exam_id: ['exams', un] } },
  { name: 'study_sessions', area: 'study', refs: { subject_id: ['subjects', un], chapter_id: ['chapters', un], plan_id: ['study_plans', un] } },
  { name: 'study_session_topics', area: 'study', refs: { session_id: ['study_sessions', out], topic_id: ['study_topics', out] }, once: ['session_id', 'topic_id'] },
  { name: 'assignments', area: 'study', refs: { subject_id: ['subjects', un] } },
  { name: 'research_sessions', area: 'other' },
  { name: 'students', area: 'tuition' },
  { name: 'class_schedules', area: 'tuition', refs: { student_id: ['students', out] }, once: ['student_id', 'weekday', 'starts_at'] },
  { name: 'attendance', area: 'tuition', refs: { student_id: ['students', out] }, once: ['student_id', 'class_on', 'starts_at'] },
  { name: 'tuition_dues', area: 'tuition', refs: { student_id: ['students', out] }, once: ['student_id', 'month', 'round'] },
  { name: 'tuition_payments', area: 'tuition', refs: { student_id: ['students', out] } },
  { name: 'money_categories', area: 'money', once: ['type', 'name'] },
  { name: 'subscriptions', area: 'money', refs: { category_id: ['money_categories', un] } },
  { name: 'transactions', area: 'money', refs: { category_id: ['money_categories', un], subscription_id: ['subscriptions', un] } },
  { name: 'budgets', area: 'money', refs: { category_id: ['money_categories', out] }, once: ['category_id', 'period', 'currency'] },
  { name: 'savings_goals', area: 'money' },
  { name: 'savings_entries', area: 'money', refs: { savings_goal_id: ['savings_goals', out] } },
  { name: 'debts', area: 'money' },
  { name: 'debt_payments', area: 'money', refs: { debt_id: ['debts', out] } },
  { name: 'exercises', area: 'fitness', once: ['name'] },
  { name: 'workout_plans', area: 'fitness' },
  { name: 'workout_plan_exercises', area: 'fitness', refs: { plan_id: ['workout_plans', out], exercise_id: ['exercises', out] } },
  { name: 'workouts', area: 'fitness', refs: { plan_id: ['workout_plans', un] } },
  { name: 'workout_sets', area: 'fitness', refs: { workout_id: ['workouts', out], exercise_id: ['exercises', out] } },
  { name: 'body_measurements', area: 'fitness', once: ['measured_on'] },
  { name: 'progress_photos', area: 'fitness' },
  { name: 'foods', area: 'food', once: ['name'] },
  { name: 'planned_meals', area: 'food', refs: { food_id: ['foods', un] } },
  { name: 'meal_plans', area: 'food' },
  { name: 'meal_plan_items', area: 'food', refs: { plan_id: ['meal_plans', out], food_id: ['foods', un] } },
  { name: 'meals', area: 'food', refs: { food_id: ['foods', un], planned_id: ['planned_meals', un] }, once: ['planned_id'] },
  { name: 'water_logs', area: 'food' },
  { name: 'routines', area: 'other' },
  { name: 'habits', area: 'other', refs: { routine_id: ['routines', un] } },
  { name: 'habit_logs', area: 'other', refs: { habit_id: ['habits', out] }, once: ['habit_id', 'done_on'] },
  { name: 'daily_checkins', area: 'other', once: ['day'] },
  { name: 'projects', area: 'tasks' },
  { name: 'project_milestones', area: 'tasks', refs: { project_id: ['projects', out] } },
  { name: 'tasks', area: 'tasks', refs: { project_id: ['projects', un] } },
  { name: 'subtasks', area: 'tasks', refs: { task_id: ['tasks', out] } },
  { name: 'task_attachments', area: 'tasks', refs: { task_id: ['tasks', out] } },
  { name: 'tracker_categories', area: 'other', once: ['name'] },
  { name: 'trackers', area: 'other', refs: { category_id: ['tracker_categories', un] } },
  { name: 'tracker_fields', area: 'other', refs: { tracker_id: ['trackers', out] } },
  { name: 'tracker_records', area: 'other', refs: { tracker_id: ['trackers', out] } },
  { name: 'goals', area: 'goals', refs: { tracker_id: ['trackers', out], tracker_field_id: ['tracker_fields', out], exercise_id: ['exercises', out] } },
  { name: 'goal_progress', area: 'goals', refs: { goal_id: ['goals', out] } },
  { name: 'dashboard_widgets', area: 'other' },
  { name: 'prayers', area: 'islamic', once: ['prayed_on', 'prayer'] },
  { name: 'tasbih_counts', area: 'islamic', once: ['counted_on', 'dhikr'] },
  { name: 'amal', area: 'islamic', once: ['name'] },
  { name: 'amal_logs', area: 'islamic', refs: { amal_id: ['amal', out] }, once: ['amal_id', 'done_on'] },
  { name: 'quran_readings', area: 'islamic' },
  { name: 'fasts', area: 'islamic', once: ['fasted_on'] },
  { name: 'prayer_amal', area: 'islamic', once: ['done_on', 'prayer'] },
  { name: 'money_counts', area: 'money' },
  { name: 'money_transfers', area: 'money' },
]
/** A running timer is only useful at that moment, and AI use is counted by the server, so neither is part of a backup. */
export const NOT_SAVED = ['study_timers', 'ai_usage']
/** Tables whose rows describe a file in the private storage. */
export const WITH_FILES = ['task_attachments', 'progress_photos']
/** The database fills these in itself. */
export const COMPUTED = ['user_id', 'category_type']
/** The parts of a profile a backup holds. */
export const SETTINGS = ['display_name', 'currency', 'timezone', 'week_starts_on', 'remind_days_before', 'remind_overdue', 'water_sizes_ml', 'appearance', 'saved_themes', 'avatar_path']
