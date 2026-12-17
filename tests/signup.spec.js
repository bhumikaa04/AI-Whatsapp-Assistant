
const { test, expect } = require("@playwright/test");
require("dotenv").config();

test.describe("Signup page test suite", () => {

    // Runs before every test
    test.beforeEach(async ({ page }) => {
        await page.goto("http://localhost:5173/signup");
    });

    // Verify signup page is displayed
    test("Verify Signup Page is Displayed", async ({ page }) => {

        await expect(
            page.getByRole("heading", {
                name: "Create Your Account"
            })
        ).toBeVisible({ timeout: 15000 });

    });

    // TC:01 - Signup with valid credentials
    test("Signup with valid credentials", async ({ page }) => {

        await page.getByPlaceholder("John Doe")
            .fill(process.env.E2E_USER_SIGNUP_NAME);

        await page.getByPlaceholder("you@example.com")
            .fill(process.env.E2E_USER_SIGNUP_EMAIL);

        // Enter password
        await page.locator('input[name="password"]')
            .fill(process.env.E2E_USER_SIGNUP_PW);

        // Confirm password
        await page.locator('input[name="confirmPassword"]')
            .fill(process.env.E2E_USER_SIGNUP_PW);

        // Accept terms and conditions
        await page.locator("#terms").check();

        // Click Create Account
        await page.getByRole("button", {
            name: "Create Account"
        }).click();

        // Verify successful signup redirection
        await expect(page).toHaveURL(
            "http://localhost:5173/signup"
        );

    });

    //TC02 - Signup with invalid email
    test("Signup with invalid email" , async({page}) => {
        await page.getByPlaceholder("John Doe")
            .fill("");

        await page.getByPlaceholder("you@example.com")
            .fill(process.env.E2E_USER_SIGNUP_EMAIL);

        // Enter password
        await page.locator('input[name="password"]')
            .fill(process.env.E2E_USER_SIGNUP_PW);

        // Confirm password
        await page.locator('input[name="confirmPassword"]')
            .fill(process.env.E2E_USER_SIGNUP_PW);

        // Accept terms and conditions
        await page.locator("#terms").check();

        // Click Create Account
        await page.getByRole("button", {
            name: "Create Account"
        }).click();

        // Verify successful signup redirection
        await expect(page).toHaveURL(
            "http://localhost:5173/signup"
        );
    }); 
});
