import { parse } from 'graphql';
import { createBridge } from './core.mjs';
// Call only from a Sites server-side authenticated handler. Configuration must
// come from server-side secrets/config, never from MCP arguments.
export function makeLinearBridge({apiKey,allowMutations=false,...budgets}={}) {
  return createBridge({...budgets,apiKey,allowMutations,parse});
}
