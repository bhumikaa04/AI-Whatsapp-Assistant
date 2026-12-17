const {test, expect} = require('@playwright/test'); 
require('dotenv').config();

test.describe('Login page test suite' , () => {
    //runs after every test 
    test.beforeEach(async({page}) => {
        await page.goto('http://localhost:5173/login') ; 
    }) ;
    
    //verify login page is displayed
    test("Verify Login Page is Displayed" , async ({page}) => {
        await expect(
            page.getByRole('heading' , {name : 'Welcome Back'})
        ).toBeVisible(); 
    }); 

    //TC:01 - enter with valid credentials 
    test('Login with valid credentials' , async({page}) => {
        await page.getByPlaceholder('you@example.com')
            .fill(process.env.E2E_USER_EMAIL);
            
        await page.locator('input[type="password"]')
            .fill(process.env.E2E_USER_PW); 

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            /\/dashboard(?:\/profile)?\/?$/
        ); 
    })

    //TC:02 - enter with invalid email 
    test('Login with invalid email' , async({page}) => {
        await page.getByPlaceholder('you@example.com')
            .fill(
                "test@gmail.com"
            );
            
        await page.locator('input[type="password"]')
            .fill(process.env.E2E_USER_PW); 

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            "http://localhost:5173/login"
        ); 

        await expect(
            page.getByText("Incorrect email or password.")
        ).toBeVisible();
    })

    //TC:03 - enter with invalid password 
    test('Login with invalid password' , async({page}) => {
        await page.getByPlaceholder('you@example.com')
            .fill(process.env.E2E_USER_EMAIL);
            
        await page.locator('input[type="password"]')
            .fill("password"); 

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            "http://localhost:5173/login"
        ); 

        await expect(
            page.getByText("Incorrect email or password.")
        ).toBeVisible();
    })

    //TC:04 - enter with empty email 
    test('Login with empty email' , async({page}) => {
            
        await page.locator('input[type="password"]')
            .fill(process.env.E2E_USER_PW); 

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            "http://localhost:5173/login"
        ); 

        await expect(
            page.getByText('Email is required')
        ).toBeVisible();
    })

    //TC:05 - enter with empty password 
    test('Login with empty password' , async({page}) => {
        await page.getByPlaceholder('you@example.com')
            .fill(process.env.E2E_USER_EMAIL);

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            "http://localhost:5173/login"
        ); 

        await expect(
            page.getByText('Password is required')
        ).toBeVisible();
    })

    //TC:06 - enter with empty credentials 
    test('Login with empty credentials' , async({page}) => {

        await page.getByLabel('Remember me for 30 days')
            .check();
        
        await page.getByRole('button', {name : 'Login'})
            .click(); 

        await expect(page).toHaveURL(
            "http://localhost:5173/login"
        ); 
        // Verify email validation
        await expect(
            page.getByText('Email is required')
        ).toBeVisible();

        // Verify password validation
        await expect(
            page.getByText('Password is required')
        ).toBeVisible();
        
    })

    // TC:07 - Verify password masking
    test('Verify Password Masking', async ({ page }) => {
    
        const passwordField = page.locator(
            'input[placeholder="••••••••"]'
        );
    
        // Verify password is masked by default
        await expect(passwordField).toHaveAttribute(
            'type', 'password'
        );
    
        // Enter password
        await passwordField.fill('password123');
    
        // Locate and click eye icon button
        const eyeButton = page.locator(
            'input[placeholder="••••••••"] + button'
        );
    
        await eyeButton.click();
    
        // Verify password is visible
        await expect(passwordField).toHaveAttribute(
            'type', 'text'
        );
    
        // Click again to hide password
        await eyeButton.click();
    
        // Verify password is masked again
        await expect(passwordField).toHaveAttribute(
            'type', 'password'
        );
    
    })

    // TC:08 - Verify Forgot Password Navigation
    test('Verify Forgot Password Navigation', async ({ page }) => {

        // Click Forgot Password
        await page.getByRole('link', {
            name: 'Forgot password?'
        }).click();

        // Verify navigation
        await expect(page).toHaveURL(
            /\/forgot-password\/?$/
        );

    });

    // TC:09 - Verify Signup Navigation
    test('Verify Signup Navigation', async ({ page }) => {

        // Click Signup link
        await page.getByRole('link', {
            name: 'Sign up for free'
        }).click();

        // Verify navigation
        await expect(page).toHaveURL(
            /\/signup\/?$/
        );

    });

    // TC:10 - Verify Remember Me functionality
    test('Verify Remember Me Checkbox', async ({ page }) => {

        const rememberMe = page.getByLabel(
            'Remember me for 30 days'
        );

        // Verify checkbox is unchecked by default
        await expect(rememberMe).not.toBeChecked();

        // Select checkbox
        await rememberMe.check();

        // Verify checkbox is checked
        await expect(rememberMe).toBeChecked();

        // Uncheck checkbox
        await rememberMe.uncheck();

        // Verify checkbox is unchecked
        await expect(rememberMe).not.toBeChecked();

    });
})