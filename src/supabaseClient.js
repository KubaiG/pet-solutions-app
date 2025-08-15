import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://fejzevaiovkuuthxxbkr.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZlanpldmFpb3ZrdXV0aHh4YmtyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTQ1ODY1ODgsImV4cCI6MjA3MDE2MjU4OH0.Bjwu3d9KOo6m1pMNPNC6xpXmsiV-xBeBesudsYzMrrg";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
