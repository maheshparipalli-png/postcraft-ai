import test from "node:test";
import assert from "node:assert/strict";
import { parseLinkedInSuitabilityOutput, headlineEditorialExclusion, sourceEditorialExclusion } from "./linkedin-suitability-output.mjs";

test("parses the suitability JSON contract", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput('{"eligible":true,"reason":"Relevant","professionalRelevance":"A specific connection"}'), {
    eligible: true, reason: "Relevant", professionalRelevance: "A specific connection",
  });
});

test("recovers a complete labelled result from near-JSON provider output", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput("eligible: true\nreason: Source supports it\nprofessionalRelevance: It affects product onboarding"), {
    eligible: true, reason: "Source supports it", professionalRelevance: "It affects product onboarding",
  });
});

test("does not accept vague or incomplete provider prose", () => {
  assert.equal(parseLinkedInSuitabilityOutput("This looks like a useful business story."), null);
  assert.equal(parseLinkedInSuitabilityOutput("eligible: true\nreason: Useful"), null);
  assert.deepEqual(parseLinkedInSuitabilityOutput("eligible: false\nreason: No direct professional relevance"), {
    eligible: false, reason: "No direct professional relevance", professionalRelevance: "",
  });
});

test("supports a complete plain text decision from gateways that omit JSON", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput("ELIGIBLE: The article explains a specific product workflow."), { eligible: true, reason: "The article explains a specific product workflow.", professionalRelevance: "The article explains a specific product workflow." });
  assert.deepEqual(parseLinkedInSuitabilityOutput("INELIGIBLE: It only concerns celebrity gossip."), { eligible: false, reason: "It only concerns celebrity gossip.", professionalRelevance: "" });
  assert.equal(parseLinkedInSuitabilityOutput('{"eligible":true,"reason":"Relevant"}'), null);
  assert.equal(parseLinkedInSuitabilityOutput("ELIGIBLE: yes"), null);
});

test("excludes personal violent crime and restocks, while preserving systemic safety reporting", () => {
  assert.ok(headlineEditorialExclusion("What we know about New York subway killing of chef Jacky Liang"));
  assert.ok(headlineEditorialExclusion("Former South African football star found murdered in Johannesburg"));
  assert.ok(headlineEditorialExclusion("PlayStation 5 is back in stock"));
  assert.ok(headlineEditorialExclusion("Amazon’s Echo Time is back down to its Black Friday price"));
  assert.equal(headlineEditorialExclusion("New workplace safety regulations follow fatal industrial accident"), null);
  assert.equal(headlineEditorialExclusion("Xbox now lets you sign in with a Google or Apple account"), null);
});

test("excludes the actual production leakage, irrespective of AI or celebrity relevance", () => {
  for (const title of [
    "How ChatGPT helped Canadian school shooter plan an attack and avoid detection",
    "AI warning from doctors as families blame ChatGPT for sons’ deaths",
    "RUSSIA ARMS TALIBAN! What Happens Next?!",
    "Family demands accountability for teenager’s suicide",
    "Several passengers die after a train crash",
    "Company responds to murder investigation after founder was shot dead",
    "Five dead in serious incident at Russian nuclear centre, officials say",
    "Six killed and 10 injured after a factory explosion",
    "At least 18 people dead following a fire",
    "Four Nipah deaths confirmed in Telangana, surveillance stepped up",
    "Health agency reports 4 deaths from Ebola outbreak",
    "Nipah outbreak claims four lives as officials raise alert",
    "Five dead in workplace safety incident at factory",
  ]) assert.ok(headlineEditorialExclusion(title), title);
  assert.ok(headlineEditorialExclusion("With battery, MagSafe and kickstand, Mophie’s Juice Pack Extreme is the do-it-all iPhone case"));
  assert.equal(headlineEditorialExclusion("Five dead code patterns to remove from your software"), null);
});

test("uses source lead and verified article lead for uninformative or reframed headlines", () => {
  assert.ok(sourceEditorialExclusion({ title: "AI's unintended consequences", summary: "Doctors warn about a chatbot after two teenagers died." }));
  assert.ok(sourceEditorialExclusion({ title: "AI safeguards are under review", summary: "A company is reviewing safeguards.", content: "The school shooter used a chatbot to plan the attack." }));
  assert.ok(sourceEditorialExclusion({ title: "AI warning from doctors as families blame ChatGPT for sons&amp;#x2019; deaths" }));
  assert.ok(sourceEditorialExclusion({ title: "How ChatGPT helped a school&#x20;shooter plan an attack" }));
});

test("excludes live emergency updates while preserving preparedness and policy coverage", () => {
  assert.ok(headlineEditorialExclusion("Emergency bushfire warning near Ballarat as fire flares again and hikers are rescued"));
  assert.ok(sourceEditorialExclusion({ title: "Island communities brace for fire season", summary: "Emergency warning issued as bushfire threatens homes; hikers rescued from the area." }));
  assert.equal(headlineEditorialExclusion("New evacuation plan aims to improve emergency preparedness"), null);
  assert.equal(sourceEditorialExclusion({ title: "Wildfire evacuation underway", summary: "Officials review the response protocol and publish an after-action review of the evacuation system." }), null);
});

test("keeps useful professional stories and focused industrial safety regulations", () => {
  for (const item of [
    { title: "How a cyberattack interrupted a major supermarket's payment systems", summary: "The company describes its recovery process and customer impact." },
    { title: "New workplace safety regulations follow fatal industrial accident", summary: "Workers died in the industrial accident. New requirements increase protective equipment and inspections." },
    { title: "Shipping companies adapt to geopolitical risks", summary: "Higher fuel costs and route changes are disrupting logistics planning." },
    { title: "How a para athlete worked with an automaker on accessible design", summary: "The athlete wanted to drive independently and received an adapted vehicle." },
    { title: "The death of legacy software", summary: "Businesses are moving to cloud services." },
    { title: "A new game engine supports first-person shooters", summary: "The framework adds rendering improvements and new developer tools." },
  ]) assert.equal(sourceEditorialExclusion(item), null, item.title);
});

 test("excludes routine retail discounts and cosmetic updates without blocking substantive design news", () => {
  assert.ok(headlineEditorialExclusion("Amazon?s newest Kindles just received their first big discount"));
  assert.ok(headlineEditorialExclusion("This is Microsoft?s new Windows 11 wallpaper"));
  assert.equal(headlineEditorialExclusion("New Windows 11 wallpaper accessibility improvements for low vision users"), null);
  assert.equal(headlineEditorialExclusion("Repairing Snap?s Specs AR glasses won?t be easy"), null);
});
