const assert = require('node:assert/strict');
const Module = require('node:module');
const test = require('node:test');

const featuredCalls = [];
const athleteVideoCalls = [];
const findByIdCalls = [];
const deliveries = [];
let playbackFixture = null;
const Video = {
  async getFeatured(...args) {
    featuredCalls.push(args);
    return [{ id: 8, status: 'approved', visibility: 'public', video_url: 'private-url', club_tenant_id: args[2] }];
  },
  async findByAthleteId(...args) {
    athleteVideoCalls.push(args);
    return [{ id: 9, status: 'approved', visibility: 'public', video_url: 'private-url', club_tenant_id: args[2] }];
  },
  async findById(...args) {
    findByIdCalls.push(args);
    return playbackFixture;
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent?.filename.endsWith('/video.controller.js')) {
    if (request === '../models/video.model') return Video;
    if (request === '../models/athlete.model') return {};
    if (request === '../models/like.model') return {};
    if (request === '../models/subscription.model') return {};
    if (request === '../utils/temporary-video-url') {
      return { generateTemporaryVideoUrl: async (url) => { deliveries.push(url); return 'signed:' + url; }, createAuthenticatedVideoDeliveryUrl: () => '' };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require('../controllers/video.controller');
Module._load = originalLoad;

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    json(body) { this.body = body; return this; }
  };
}

function accessRequest(role, tenantId = null) {
  return {
    adminAccessOverride: true,
    adminAccessRole: role,
    userId: 5,
    user: { user_type: role === 'scout' ? 'scout' : 'club', club_tenant_id: tenantId }
  };
}

test.beforeEach(() => {
  featuredCalls.length = 0;
  athleteVideoCalls.length = 0;
  findByIdCalls.length = 0;
  deliveries.length = 0;
  playbackFixture = null;
});

test('custom admin profile reads only the persisted tenant scope', async () => {
  const featured = makeResponse();
  await controller.getFeaturedVideos({ ...accessRequest('exclusive_club', 44), query: {} }, featured);

  const athlete = makeResponse();
  await controller.getAthleteVideos({
    ...accessRequest('exclusive_club', 44), params: { athleteId: '12' }
  }, athlete);

  assert.equal(featuredCalls.length, 1);
  assert.equal(featuredCalls[0][2], 44);
  assert.equal(athleteVideoCalls.length, 1);
  assert.equal(athleteVideoCalls[0][2], 44);
  assert.deepEqual(featured.body.map(video => video.id), [8]);
  assert.equal(featured.body[0].video_url, null);
  assert.deepEqual(athlete.body.map(video => video.id), [9]);
  assert.equal(athlete.body[0].video_url, null);
});

test('custom profile without a real tenant receives no global athlete/video data', async () => {
  const featured = makeResponse();
  await controller.getFeaturedVideos({ ...accessRequest('exclusive_club'), query: {} }, featured);
  const athlete = makeResponse();
  await controller.getAthleteVideos({ ...accessRequest('exclusive_club'), params: { athleteId: '12' } }, athlete);

  assert.deepEqual(featured.body, []);
  assert.deepEqual(athlete.body, []);
  assert.deepEqual(featuredCalls, []);
  assert.deepEqual(athleteVideoCalls, []);
});

test('scout profile receives real global data and preserves the 24-hour delay in queries', async () => {
  const featured = makeResponse();
  await controller.getFeaturedVideos({ ...accessRequest('scout'), query: {} }, featured);
  assert.equal(featuredCalls.length, 1);
  assert.equal(featuredCalls[0][1], true);
  assert.equal(featuredCalls[0][2], null);
});

test('admin scout playback uses real approved public media after the 24-hour delay', async () => {
  playbackFixture = {
    id: 15,
    user_id: 90,
    status: 'approved',
    visibility: 'public',
    club_tenant_id: null,
    created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    video_url: 'private-url'
  };
  const response = makeResponse();
  await controller.getPlaybackUrl({ ...accessRequest('scout'), params: { id: '15' } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(findByIdCalls, [['15', null]]);
  assert.deepEqual(deliveries, ['private-url']);
  assert.equal(response.body.playback_url, 'signed:private-url');
  assert.equal(response.body.admin_access_override, true);
  assert.equal(response.headers['Cache-Control'], 'no-store, private');
});

test('admin scout cannot play a video before the normal delay', async () => {
  playbackFixture = {
    id: 15,
    status: 'approved',
    visibility: 'public',
    club_tenant_id: null,
    created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    video_url: 'private-url'
  };
  const response = makeResponse();
  await controller.getPlaybackUrl({ ...accessRequest('scout'), params: { id: '15' } }, response);

  assert.equal(response.statusCode, 403);
  assert.deepEqual(deliveries, []);
});
