import assert from "node:assert/strict";
import test from "node:test";
import Meeting, { MEETING_STATUSES } from "./meeting.model.js";
import MeetingUpdate from "./meetingUpdate.model.js";
import {
  parseCreateMeeting,
  parseCreateMeetingUpdate,
  parseMeetingListQuery,
  parseMeetingUpdate,
  parseMeetingUpdateEdit,
} from "./meeting.validation.js";

const meetingFields = () => ({
  projectId: "0123456789abcdef01234567",
  title: "Daily Standup",
  scheduledAt: new Date("2027-01-02T09:00:00.000Z"),
  createdBy: "1123456789abcdef01234567",
});

const meetingUpdateFields = () => ({
  meetingId: "2123456789abcdef01234567",
  projectId: "0123456789abcdef01234567",
  userId: "3123456789abcdef01234567",
  yesterday: "Reviewed the sprint plan",
  today: "Implement the next task",
  blockers: "",
});

test("meeting model requires project, title, schedule, creator and valid status", async () => {
  const missing = new Meeting({});
  await assert.rejects(missing.validate(), (error) => {
    assert.ok(error.errors.projectId);
    assert.ok(error.errors.title);
    assert.ok(error.errors.scheduledAt);
    assert.ok(error.errors.createdBy);
    return true;
  });
  const invalid = new Meeting({ ...meetingFields(), status: "IN_PROGRESS" });
  await assert.rejects(invalid.validate(), (error) => {
    assert.ok(error.errors.status);
    return true;
  });
  const invalidProject = new Meeting({
    ...meetingFields(),
    projectId: "not-an-object-id",
  });
  await assert.rejects(invalidProject.validate(), (error) => {
    assert.ok(error.errors.projectId);
    return true;
  });
  assert.deepEqual(MEETING_STATUSES, ["SCHEDULED", "COMPLETED", "CANCELLED"]);
});

test("meeting update model requires its references and standup content", async () => {
  const missing = new MeetingUpdate({});
  await assert.rejects(missing.validate(), (error) => {
    assert.ok(error.errors.meetingId);
    assert.ok(error.errors.projectId);
    assert.ok(error.errors.userId);
    assert.ok(error.errors.yesterday);
    assert.ok(error.errors.today);
    return true;
  });
  const invalid = new MeetingUpdate({
    ...meetingUpdateFields(),
    yesterday: " ",
  });
  await assert.rejects(invalid.validate(), (error) => {
    assert.ok(error.errors.yesterday);
    return true;
  });
  const invalidMeeting = new MeetingUpdate({
    ...meetingUpdateFields(),
    meetingId: "not-an-object-id",
  });
  await assert.rejects(invalidMeeting.validate(), (error) => {
    assert.ok(error.errors.meetingId);
    return true;
  });
});

test("meeting and update indexes scope reads and enforce one update per user", () => {
  const meetingIndexes = Meeting.schema.indexes();
  const updateIndexes = MeetingUpdate.schema.indexes();
  assert.ok(
    meetingIndexes.some(
      ([fields]) =>
        fields.projectId === 1 &&
        fields.scheduledAt === -1 &&
        fields._id === -1,
    ),
  );
  assert.ok(
    updateIndexes.some(
      ([fields, options]) =>
        fields.meetingId === 1 &&
        fields.userId === 1 &&
        options.unique === true,
    ),
  );
  assert.ok(
    updateIndexes.some(
      ([fields]) =>
        fields.projectId === 1 &&
        fields.meetingId === 1 &&
        fields.createdAt === 1,
    ),
  );
});

test("meeting parsers validate fields and discard client-owned identity and status", () => {
  const parsed = parseCreateMeeting({
    title: "  Planning  ",
    description: "  Review sprint work ",
    scheduledAt: "2027-01-02T09:00:00.000Z",
    projectId: "untrusted",
    createdBy: "untrusted",
    status: "COMPLETED",
  });
  assert.deepEqual(parsed, {
    title: "Planning",
    description: "Review sprint work",
    scheduledAt: new Date("2027-01-02T09:00:00.000Z"),
  });
  assert.deepEqual(parseMeetingUpdate({ title: "Updated" }), {
    title: "Updated",
  });
  assert.throws(
    () =>
      parseCreateMeeting({
        title: "Bad schedule",
        scheduledAt: "2027-01-02T09:00",
      }),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      parseCreateMeeting({
        title: "Bad schedule",
        scheduledAt: "2027-02-30T09:00:00Z",
      }),
    { statusCode: 400 },
  );
  assert.throws(() => parseMeetingUpdate({ status: "CANCELLED" }), {
    statusCode: 400,
  });
});

test("meeting list and standup parsers validate filters and content limits", () => {
  assert.deepEqual(parseMeetingListQuery({ status: "scheduled", page: "2" }), {
    page: 2,
    limit: 25,
    status: "SCHEDULED",
  });
  assert.throws(() => parseMeetingListQuery({ status: "UNKNOWN" }), {
    statusCode: 400,
  });
  assert.deepEqual(
    parseCreateMeetingUpdate({
      yesterday: "  Prepared demo ",
      today: "Implement API",
      blockers: "",
      userId: "untrusted",
      projectId: "untrusted",
    }),
    {
      yesterday: "Prepared demo",
      today: "Implement API",
      blockers: "",
    },
  );
  assert.deepEqual(parseMeetingUpdateEdit({ blockers: "Needs review" }), {
    blockers: "Needs review",
  });
  assert.throws(
    () =>
      parseCreateMeetingUpdate({
        yesterday: "",
        today: "Work",
      }),
    { statusCode: 400 },
  );
  assert.throws(
    () =>
      parseMeetingUpdateEdit({
        today: "x".repeat(5001),
      }),
    { statusCode: 400 },
  );
});
