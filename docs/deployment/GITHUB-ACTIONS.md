# GitHub Actions

The repository includes a CI workflow at `.github/workflows/ci.yml`. It checks the frontend, backend and AI service when it is enabled.

The workflow is deliberately gated by the repository variable `VERTEXLEARN_ENABLE_HOSTED_CI`. Leave this variable unset or set to `false` until the company account's plan, remaining Actions allowance, reset window and budget controls have been checked.

The project has a strict **₹0 / $0** spending limit. For any approved free-tier usage, the project must warn at 50% and stop at 60%. If the current allowance or account usage cannot be verified, do not start a hosted run.

The current workflow is CI only. It does not publish packages, build and push production images, or deploy the application. Deployment and production configuration belong to Phase 5.
