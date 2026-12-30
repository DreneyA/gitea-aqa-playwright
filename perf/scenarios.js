// Runs in k6, started by scripts/load-test.ts, which prepares the data and passes it in the environment.
import http from 'k6/http';
import { check } from 'k6';

const { MODE, BASE_URL, TOKEN, OWNER, REPO, SEARCH } = __ENV;
const { requestsPerSecond, limits } = JSON.parse(open('./baseline.json'));

// One endpoint for each kind of work: the database, the permission filter, and Git.
const requests = {
  issues: {
    path: `/repos/${OWNER}/${REPO}/issues?state=all&limit=50`,
    isRight: (body) => body.length === 50,
  },
  search: {
    path: `/repos/search?q=${SEARCH}&limit=50`,
    isRight: (body) => body.data.length === 10,
  },
  file: {
    path: `/repos/${OWNER}/${REPO}/contents/README.md`,
    isRight: (body) => body.path === 'README.md',
  },
};
const names = Object.keys(requests);

const load = (name) => ({
  // Requests start at a fixed rate. With a fixed number of users a slow server would get fewer requests,
  // and the result would look better than it is.
  executor: 'constant-arrival-rate',
  rate: requestsPerSecond,
  timeUnit: '1s',
  duration: '30s',
  startTime: '5s',
  preAllocatedVUs: 20,
  maxVUs: 60,
  env: { REQUEST: name },
});

const smoke = (name) => ({ executor: 'shared-iterations', iterations: 5, env: { REQUEST: name } });

const isLoad = MODE === 'load';

export const options = {
  scenarios: {
    // Fills caches. Its requests are not measured.
    ...(isLoad ? { warmup: { executor: 'constant-vus', vus: 3, duration: '5s' } } : {}),
    ...Object.fromEntries(names.map((name) => [name, (isLoad ? load : smoke)(name)])),
  },
  thresholds: {
    checks: ['rate==1'],
    ...(isLoad ? { dropped_iterations: ['count==0'] } : {}),
    ...Object.fromEntries(
      names.map((name) => [
        `http_req_duration{scenario:${name}}`,
        // The smoke run proves that the script works. It is too short to judge the speed.
        isLoad ? [`p(95)<${limits[name]}`] : ['max>0'],
      ]),
    ),
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
};

export default function () {
  const name = __ENV.REQUEST ?? names[__ITER % names.length];
  const { path, isRight } = requests[name];
  const response = http.get(`${BASE_URL}/api/v1${path}`, {
    headers: { Authorization: `token ${TOKEN}` },
    tags: { name },
  });
  // An empty or wrong answer is fast. It must not count as a good result.
  check(response, {
    'status is 200': ({ status }) => status === 200,
    'the answer has the prepared data': ({ status, body }) =>
      status === 200 && isRight(JSON.parse(body)),
  });
}

/** Everything goes to the script that started k6. */
export const handleSummary = ({ metrics }) => ({ stdout: JSON.stringify(metrics) });
