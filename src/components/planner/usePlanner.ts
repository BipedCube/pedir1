import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../../lib/db';
import { emptyPlanner, migratePlanner, type Planner } from '../../lib/planner';

export function usePlanner() {
  const [planner, setPlanner] = useState<Planner | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const subscription = liveQuery(() => db.planner.get('singleton')).subscribe({
      next: data => setPlanner(migratePlanner(data ?? emptyPlanner())),
      error: () => setFailed(true),
    });
    return () => subscription.unsubscribe();
  }, []);
  return { planner, failed, setPlanner };
}
