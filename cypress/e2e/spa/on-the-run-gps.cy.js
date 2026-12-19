/**
 * "Next to me" with the browser's position: the page asks the API of the
 * region for the stops around the position, then asks the same API for those
 * stops' departures.
 *
 * The browser position and every API are stubbed, so each city runs
 * hermetically: Wuppertal (VRR), Berlin (VBB by region, BVG when named) and
 * Munich (MVG by region). The cities are chosen by the real region routing and
 * nearby source; only the network and the GPS reading are replaced.
 */
const CONFIG_TOML_KEY = "mvg_departures_config_toml";

const WUPPERTAL_HBF = { latitude: 51.255_2, longitude: 7.149_3 };
const BERLIN_ALEXANDERPLATZ = { latitude: 52.521_918, longitude: 13.413_214 };
const MUNICH_GIESING = { latitude: 48.110_7, longitude: 11.596_5 };

const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" };

function onTheRunConfig(adapters) {
  return `
[[on_the_run]]
radius_meters = 500
use_adapters = [${adapters.map((adapter) => `"${adapter}"`).join(", ")}]
refresh_interval_seconds = 3600
smart_sub_stops = false
`;
}

/** Opens "Next to me" as if the browser were at the given position. */
function visitAt(latitude, longitude, adapters) {
  cy.visit("/#on-the-run", {
    onBeforeLoad(win) {
      win.localStorage.setItem(CONFIG_TOML_KEY, onTheRunConfig(adapters));
      cy.stub(win.navigator.geolocation, "getCurrentPosition").callsFake(
        (success) =>
          success({
            coords: { latitude, longitude, accuracy: 5 },
            timestamp: Date.now(),
          }),
      );
    },
  });
}

function vbbDepartures() {
  const when = new Date(Date.now() + 5 * 60_000).toISOString();
  return {
    departures: [
      {
        when,
        plannedWhen: when,
        line: { name: "U5", product: "subway" },
        direction: "Hauptbahnhof",
        platform: "1",
        cancelled: false,
        realtime: true,
        remarks: [],
      },
    ],
  };
}

function vrrDepartures() {
  const when = new Date(Date.now() + 5 * 60_000);
  const dateTime = {
    year: String(when.getFullYear()),
    month: String(when.getMonth() + 1),
    day: String(when.getDate()),
    hour: String(when.getHours()),
    minute: String(when.getMinutes()),
  };
  return {
    departureList: [
      {
        dateTime,
        servingLine: {
          number: "IC 2048 InterCity",
          trainType: "IC",
          trainNum: "2048",
          name: "Zug",
          motType: "15",
          direction: "Stuttgart Hauptbahnhof",
        },
        platform: "1",
      },
      {
        dateTime,
        servingLine: {
          number: "",
          name: "Schwebebahn",
          motType: "11",
          direction: "Oberbarmen",
        },
        platform: "S1",
      },
    ],
  };
}

function mvgDepartures() {
  const time = Date.now() + 5 * 60_000;
  return [
    {
      realtimeDepartureTime: time,
      plannedDepartureTime: time,
      delayInMinutes: 0,
      platform: 2,
      realtime: true,
      label: "U6",
      destination: "Garching-Forschungszentrum",
      transportType: "UBAHN",
      cancelled: false,
      messages: [],
    },
  ];
}

describe("SPA on-the-run GPS coordinate search by city", () => {
  it("finds the stops around Wuppertal Hbf and shows their VRR departures", () => {
    cy.intercept("**/vrr/XML_STOPFINDER_REQUEST*", (request) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("type_sf")).to.eq("coord");
      expect(params.get("coord")).to.eq("7.1493:51.2552:WGS84[DD.ddddd]");
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: {
          stopFinder: {
            itdOdvAssignedStops: [
              {
                stopID: "11376",
                gid: "de:05124:11376",
                name: "Wuppertal Hbf",
                nameWithPlace: "Wuppertal Hbf",
                place: "Wuppertal",
                x: "7.149323",
                y: "51.255080",
                distance: "12",
              },
            ],
          },
        },
      });
    }).as("nearbyStops");

    cy.intercept("**/vrr/XML_DM_REQUEST*", (request) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("name_dm")).to.eq("de:05124:11376");
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: vrrDepartures(),
      });
    }).as("departures");

    visitAt(
      WUPPERTAL_HBF.latitude,
      WUPPERTAL_HBF.longitude,
      ["vrr"],
    );

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "Wuppertal Hbf",
    );
    cy.get("#departures").should("contain", "IC 2048");
    cy.get("#departures").should("contain", "Stuttgart Hauptbahnhof");
    cy.get("#departures").should("contain", "Schwebebahn");
  });

  it("picks VBB for a position in Berlin and asks VBB for nearby stops", () => {
    cy.intercept("**/locations/nearby*", (request) => {
      const url = new URL(request.url);
      expect(url.hostname).to.eq("v6.bvg.transport.rest");
      expect(url.searchParams.get("latitude")).to.eq(
        String(BERLIN_ALEXANDERPLATZ.latitude),
      );
      expect(url.searchParams.get("longitude")).to.eq(
        String(BERLIN_ALEXANDERPLATZ.longitude),
      );
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: [
          {
            type: "stop",
            id: "900100003",
            name: "S+U Alexanderplatz Bhf (Berlin)",
            location: { latitude: 52.521_508, longitude: 13.411_267 },
            distance: 139,
          },
        ],
      });
    }).as("nearbyStops");

    cy.intercept("**/stops/900100003/departures*", (request) => {
      expect(new URL(request.url).hostname).to.eq("v6.bvg.transport.rest");
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: vbbDepartures(),
      });
    }).as("departures");

    visitAt(
      BERLIN_ALEXANDERPLATZ.latitude,
      BERLIN_ALEXANDERPLATZ.longitude,
      ["auto"],
    );

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "S+U Alexanderplatz Bhf",
    );
    cy.get("#departures").should("contain", "U5");
    cy.get("#departures").should("contain", "Hauptbahnhof");
  });

  it("asks the proxied official BVG search for a position in Berlin when BVG is named", () => {
    cy.intercept("**/bvg/api/search/v1/locations/byCoordinates/de*", (request) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("latitude")).to.eq(
        String(BERLIN_ALEXANDERPLATZ.latitude),
      );
      expect(params.get("longitude")).to.eq(
        String(BERLIN_ALEXANDERPLATZ.longitude),
      );
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: [
          {
            name: "S+U Alexanderplatz Bhf (Berlin)",
            type: "HST",
            latitude: "52.521508",
            longitude: "13.411267",
            id: "A=1@O=S+U Alexanderplatz Bhf (Berlin)@X=13411267@Y=52521508@L=900100003@",
          },
        ],
      });
    }).as("nearbyStops");

    cy.intercept("**/stops/900100003/departures*", (request) => {
      expect(new URL(request.url).hostname).to.eq("v6.bvg.transport.rest");
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: vbbDepartures(),
      });
    }).as("departures");

    visitAt(
      BERLIN_ALEXANDERPLATZ.latitude,
      BERLIN_ALEXANDERPLATZ.longitude,
      ["bvg"],
    );

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "S+U Alexanderplatz Bhf",
    );
    cy.get("#departures").should("contain", "U5");
  });

  it("uses ?coord over the browser position until the locator button is pressed", () => {
    const fixed = {
      latitude: 52.48755504398891,
      longitude: 13.323539264493913,
    };
    const requested = [];
    let geolocationCalls = 0;

    cy.intercept("**/locations/nearby*", (request) => {
      const url = new URL(request.url);
      expect(url.hostname).to.eq("v6.bvg.transport.rest");
      const latitude = Number(url.searchParams.get("latitude"));
      const longitude = Number(url.searchParams.get("longitude"));
      requested.push({ latitude, longitude });
      const atFixedPosition =
        latitude === fixed.latitude && longitude === fixed.longitude;
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: [
          {
            type: "stop",
            id: atFixedPosition ? "900100003" : "900100002",
            name: atFixedPosition
              ? "S+U Alexanderplatz Bhf (Berlin)"
              : "S+U Potsdamer Platz Bhf (Berlin)",
            location: { latitude, longitude },
            distance: 10,
          },
        ],
      });
    }).as("nearbyStops");

    cy.intercept("**/stops/*/departures*", (request) => {
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: vbbDepartures(),
      });
    }).as("departures");

    cy.visit(
      "/?coord=52.48755504398891,%2013.323539264493913#on-the-run",
      {
        onBeforeLoad(win) {
          win.localStorage.setItem(CONFIG_TOML_KEY, onTheRunConfig(["auto"]));
          cy.stub(win.navigator.geolocation, "getCurrentPosition").callsFake(
            (success) => {
              geolocationCalls += 1;
              success({
                coords: {
                  latitude: BERLIN_ALEXANDERPLATZ.latitude,
                  longitude: BERLIN_ALEXANDERPLATZ.longitude,
                  accuracy: 5,
                },
                timestamp: Date.now(),
              });
            },
          );
        },
      },
    );

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "S+U Alexanderplatz Bhf",
    );
    cy.wrap(null).should(() => expect(geolocationCalls).to.eq(0));

    cy.get('button[aria-label="Update location"]').click();

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "S+U Potsdamer Platz Bhf",
    );
    cy.wrap(null).should(() => expect(geolocationCalls).to.eq(1));
    cy.then(() => {
      expect(requested).to.deep.eq([
        fixed,
        {
          latitude: BERLIN_ALEXANDERPLATZ.latitude,
          longitude: BERLIN_ALEXANDERPLATZ.longitude,
        },
      ]);
    });
  });

  it("picks MVG for a position in Munich and asks MVG for nearby stops", () => {
    cy.intercept("**/api/bgw-pt/v3/stations/nearby*", (request) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("latitude")).to.eq(String(MUNICH_GIESING.latitude));
      expect(params.get("longitude")).to.eq(String(MUNICH_GIESING.longitude));
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: [
          {
            globalId: "de:09162:1110",
            name: "Giesing",
            latitude: 48.110_6,
            longitude: 11.596_4,
            distanceInMeters: 10,
          },
        ],
      });
    }).as("nearbyStops");

    cy.intercept("**/api/bgw-pt/v3/departures*", (request) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("globalId")).to.eq("de:09162:1110");
      request.reply({
        statusCode: 200,
        headers: CORS_HEADERS,
        body: mvgDepartures(),
      });
    }).as("departures");

    visitAt(MUNICH_GIESING.latitude, MUNICH_GIESING.longitude, ["auto"]);

    cy.wait("@nearbyStops");
    cy.wait("@departures");
    cy.get("#departures .direction-header", { timeout: 15000 }).should(
      "contain",
      "Giesing",
    );
    cy.get("#departures").should("contain", "U6");
    cy.get("#departures").should("contain", "Garching-Forschungszentrum");
  });
});
