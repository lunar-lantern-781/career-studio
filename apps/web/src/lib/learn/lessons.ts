import type { StepLesson } from "./course";
import { asyncAwait } from "./cs/asyncAwait";
import { asyncExceptions } from "./cs/asyncExceptions";
import { cancellation } from "./cs/cancellation";
import { diLifetimes } from "./cs/diLifetimes";
import { joins } from "./cs/joins";
import { patternMatching } from "./cs/patternMatching";
import { dictionaries } from "./cs/dictionaries";
import { groupBy } from "./cs/groupBy";
import { nullableReferences } from "./cs/nullableReferences";
import { records } from "./cs/records";
import { linq } from "./cs/linq";
import { valueAndReferenceTypes } from "./cs/valueAndReferenceTypes";
import { binarySearch } from "./dsa/binarySearch";
import { bubbleSort } from "./dsa/bubbleSort";
import { linkedLists } from "./dsa/linkedLists";
import { queues } from "./dsa/queues";
import { recursion } from "./dsa/recursion";
import { reverseList } from "./dsa/reverseList";
import { searchTree } from "./dsa/searchTree";
import { stacks } from "./dsa/stacks";
import { twoPointers } from "./dsa/twoPointers";
import { closures } from "./js/closures";
import { eventLoop } from "./js/eventLoop";
import { valuesAndReferences } from "./js/valuesAndReferences";
import { criticalPath } from "./pm/criticalPath";
import { risk } from "./pm/risk";
import { stakeholders } from "./pm/stakeholders";
import { tripleConstraint } from "./pm/tripleConstraint";
import { workBreakdown } from "./pm/workBreakdown";
import { apiGatewaySteps } from "./steps/apiGatewaySteps";
import { cachingSteps } from "./steps/cachingSteps";
import { loadBalancingSteps } from "./steps/loadBalancingSteps";
import { requestPath } from "./steps/requestPath";
import { generics } from "./ts/generics";
import { typesCatchMistakes } from "./ts/typesCatchMistakes";
import { unionsAndNarrowing } from "./ts/unionsAndNarrowing";
import { scaleUpOrOut } from "./steps/scaleUpOrOut";
import { survivingFailure } from "./steps/survivingFailure";

/**
 * Every lesson that ships with the application, whole, in the order they are best taken. This file carries all
 * of their words and pictures, so pages must not import it: a page that lists lessons uses the small index
 * (lessonIndex.ts) and a lesson's own page loads just that lesson. It is for the tests, which check every
 * lesson, and for making the index.
 */
export const LESSONS: StepLesson[] = [requestPath, scaleUpOrOut, loadBalancingSteps, cachingSteps, apiGatewaySteps, survivingFailure, valuesAndReferences, closures, eventLoop, typesCatchMistakes, unionsAndNarrowing, generics, valueAndReferenceTypes, nullableReferences, records, patternMatching, linq, dictionaries, groupBy, joins, asyncAwait, asyncExceptions, cancellation, diLifetimes, binarySearch, twoPointers, bubbleSort, stacks, queues, linkedLists, reverseList, recursion, searchTree, tripleConstraint, workBreakdown, criticalPath, risk, stakeholders];
