/**
 * The agent instructions dialog: the robot button in the status bar opens the
 * statically served markdown full screen, its copy buttons put the markdown
 * and its URL on the clipboard, and the close button / Escape close it.
 *
 * The dialog's selectors and actions live in `cypress/support/commands.js`.
 */
const CONFIG_TOML_KEY = "mvg_departures_config_toml";

const CONFIG_TOML = `
[display]
title = "Agent instructions e2e"
refresh_interval_seconds = 20

[[routes]]
path = "/"

[[routes.stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
show_ungrouped = true
`;

const SERVED_MARKDOWN =
  "# Test agent instructions\n\nThis came from the markdown URL.\n";

function openSpa() {
  cy.intercept("**/api/bgw-pt/v3/**", { statusCode: 200, body: [] });
  cy.visit("/", {
    onBeforeLoad(win) {
      win.localStorage.setItem(CONFIG_TOML_KEY, CONFIG_TOML);
    },
  });
}

function stubInstructions(statusCode = 200, body = SERVED_MARKDOWN) {
  cy.intercept("GET", "**/agent-instructions.md", {
    statusCode,
    contentType: "text/markdown",
    body,
  }).as("instructions");
}

describe("agent instructions", () => {
  it("opens full screen from the robot icon and shows the served markdown", () => {
    cy.intercept("GET", "**/agent-instructions.md").as("instructions");
    openSpa();

    cy.openAgentInstructions();
    cy.expectFullScreen(".agent-instructions-panel");
    cy.wait("@instructions").its("response.statusCode").should("eq", 200);
    cy.agentInstructionsMarkdown().should("contain", "# Agent instructions");
    cy.agentInstructionsMarkdown().should(
      "contain",
      'How the "Next to me" page behaves',
    );
    cy.agentInstructionsUrl()
      .invoke("val")
      .should("match", /\/agent-instructions\.md$/);
  });

  it("loads the markdown from the URL and copies it to the clipboard", () => {
    stubInstructions();
    openSpa();
    cy.recordClipboard();

    cy.openAgentInstructions();
    cy.wait("@instructions");
    cy.agentInstructionsMarkdown().should("have.text", SERVED_MARKDOWN);

    cy.copyAgentInstructions();
    cy.copiedText().should("equal", SERVED_MARKDOWN);
    cy.agentInstructionsCopyButton().should("contain", "Copied!");
  });

  it("copies the markdown URL to the clipboard", () => {
    stubInstructions();
    openSpa();
    cy.recordClipboard();
    cy.openAgentInstructions();

    cy.agentInstructionsUrl()
      .invoke("val")
      .then((url) => {
        expect(url).to.equal(`${Cypress.config("baseUrl")}/agent-instructions.md`);
        cy.copyAgentInstructionsUrl();
        cy.copiedText().should("equal", url);
      });
    cy.agentInstructionsCopyUrlButton().should("contain", "Copied!");
  });

  it("shows why the instructions could not be loaded", () => {
    stubInstructions(503, "unavailable");
    openSpa();

    cy.openAgentInstructions();
    cy.agentInstructions().should(
      "contain",
      "Could not load the agent instructions",
    );
    cy.agentInstructionsCopyButton().should("be.disabled");
  });

  it("closes with the close button", () => {
    stubInstructions();
    openSpa();
    cy.openAgentInstructions();

    cy.closeAgentInstructions();
  });

  it("closes with Escape", () => {
    stubInstructions();
    openSpa();
    cy.openAgentInstructions();

    cy.dismissAgentInstructionsWithEscape();
  });

  it("fits a phone screen without sideways scrolling", () => {
    cy.viewport(390, 844);
    stubInstructions();
    openSpa();

    cy.openAgentInstructions();
    cy.expectFullScreen(".agent-instructions-panel");
    cy.expectNoSidewaysScroll();
    cy.expectTapTarget('[aria-label="Close agent instructions"]');
    cy.expectTapTarget('[aria-label="Copy agent instructions"]');
  });
});
