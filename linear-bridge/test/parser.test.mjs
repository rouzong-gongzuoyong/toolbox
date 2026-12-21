import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from 'graphql';
import {createBridge} from '../src/core.mjs';
test('real graphql-js parser: fragments allowed, mixed operations and disguised mutations denied',async()=>{let calls=0;const b=createBridge({apiKey:'mock-key',parse,allowMutations:true,fetchImpl:async()=>{calls++;return new Response('{"data":{"x":1}}');}});assert.equal((await b.query({query:'query X { viewer { ...V } } fragment V on User { id }'})).ok,true);assert.equal((await b.query({query:'mutation X { example }'})).code,'OPERATION_NOT_ALLOWED');assert.equal((await b.query({query:'query X { viewer { id } } mutation Y { example }',operationName:'X'})).code,'OPERATION_NOT_ALLOWED');assert.equal((await b.query({query:'query {'})).code,'INVALID_GRAPHQL');assert.equal((await b.mutation({query:'mutation X { example }'})).ok,true);assert.equal(calls,2);});
