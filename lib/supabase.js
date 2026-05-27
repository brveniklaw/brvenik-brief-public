import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://myuhpzuktwcvibljllcy.supabase.co'
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15dWhwenVrdHdjdmlibGpsbGN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgyNTc5NjgsImV4cCI6MjA5MzgzMzk2OH0.ir2jpVZej9Hzgq5cqQAGyGkE-0EcI1Te3YIkzYfBOJ4'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
