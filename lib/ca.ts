export interface TeamMembersRequirement {
  min?: number;
  max?: number;
  exact?: number;
}

export interface CaRequirements {
  team_members?: TeamMembersRequirement;
}

/**
 * True si la task de Combat Achievement requiere un grupo (no se puede hacer
 * solo). `max: 1` son tasks explicitamente solo, no grupales.
 */
export function isTeamTask(requirements?: CaRequirements | null): boolean {
  const tm = requirements?.team_members;
  if (!tm) return false;
  return (
    (typeof tm.min === "number" && tm.min > 1) ||
    (typeof tm.max === "number" && tm.max > 1) ||
    (typeof tm.exact === "number" && tm.exact > 1)
  );
}
