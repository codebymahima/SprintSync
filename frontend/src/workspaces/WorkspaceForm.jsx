import { useState } from "react";
import { createWorkspace } from "./workspaceApi.js";

function WorkspaceForm({ accessToken, onCreated }) {
  const [employeeIdRequired, setEmployeeIdRequired] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const body = {
      name: formData.get("name"),
      description: formData.get("description"),
      employeeIdRequired,
    };
    if (employeeIdRequired) {
      body.employeeId = formData.get("employeeId");
    }

    try {
      const data = await createWorkspace(accessToken, body);
      onCreated(data.workspace);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="workspace-form" onSubmit={handleSubmit}>
      <label>
        Workspace name
        <input
          autoComplete="organization"
          maxLength={100}
          name="name"
          placeholder="e.g. Northstar Product Team"
          required
        />
      </label>
      <label>
        Description <span className="optional-label">Optional</span>
        <textarea
          maxLength={2000}
          name="description"
          placeholder="What does this workspace coordinate?"
          rows={3}
        />
      </label>
      <label className="workspace-checkbox">
        <input
          checked={employeeIdRequired}
          onChange={(event) => setEmployeeIdRequired(event.target.checked)}
          type="checkbox"
        />
        Require an employee ID for workspace members
      </label>
      {employeeIdRequired && (
        <label>
          Your employee ID
          <input
            autoComplete="off"
            maxLength={64}
            name="employeeId"
            pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,63}"
            placeholder="e.g. EMP-104"
            required
          />
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="button button-primary"
        disabled={isSubmitting}
        type="submit"
      >
        {isSubmitting ? "Creating workspace…" : "Create workspace"}
      </button>
    </form>
  );
}

export default WorkspaceForm;
