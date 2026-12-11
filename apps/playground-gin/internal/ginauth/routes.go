package ginauth

import (
	"net/http"

	"example.com/app/internal/auth"
	"example.com/app/internal/httpx"
	"github.com/gin-gonic/gin"
)

// authed returns the session context or an UNAUTHENTICATED error.
func (a *Auth) authed(c *gin.Context) (*auth.Context, bool) {
	session := a.Context(c)
	if session == nil {
		a.Abort(c, auth.Fail(auth.Unauthenticated))
		return nil, false
	}
	return session, true
}

// handler adapts a function that returns an error.
func (a *Auth) handler(fn func(c *gin.Context) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		if err := fn(c); err != nil {
			a.Abort(c, err)
		}
	}
}

// tokenRoute refuses browsers unless their origin is allowed (JWT-LOGIN-005). It reports
// whether the request may go on.
func (a *Auth) tokenRoute(c *gin.Context) bool {
	o, hasOrigin := header(c, "Origin")
	fetchSite, hasFetchSite := header(c, "Sec-Fetch-Site")
	browser := hasOrigin || (hasFetchSite && fetchSite != "none")
	if _, allowed := a.tokenOrigins[o]; browser && !(hasOrigin && allowed) {
		if err := a.service.CSRFRejected(detached(c), a.rc(c)); err != nil {
			a.Abort(c, err)
			return false
		}
		a.Abort(c, &auth.Error{Code: auth.CSRFFailed, Message: "Request origin could not be verified."})
		return false
	}
	return true
}

func noContent(c *gin.Context) {
	c.Status(http.StatusNoContent)
	c.Writer.WriteHeaderNow()
}

// RegisterRoutes mounts the authentication routes on group, which must be the
// group for http.basePath (HTTP binding: AUTHENTICATION_SPEC §11).
func (a *Auth) RegisterRoutes(group *gin.RouterGroup) {
	group.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store") // AUTHN-ME-003, SEC-HTTP-001
		c.Header("Referrer-Policy", "no-referrer")
		c.Next()
	})
	svc := a.service
	ctx := detached

	// Token profile routes exist only when it is on; otherwise they are NOT_FOUND (JWT-SCOPE-001).
	if svc.TokensEnabled() {
		group.POST("/token", a.handler(func(c *gin.Context) error {
			if !a.tokenRoute(c) {
				return nil
			}
			result, err := svc.TokenLogin(ctx(c), httpx.Body(c), a.rc(c))
			if err != nil {
				return err
			}
			c.JSON(http.StatusOK, result)
			return nil
		}))

		group.POST("/token/refresh", a.handler(func(c *gin.Context) error {
			if !a.tokenRoute(c) {
				return nil
			}
			pair, err := svc.Refresh(ctx(c), httpx.Body(c), a.rc(c))
			if err != nil {
				return err
			}
			c.JSON(http.StatusOK, pair)
			return nil
		}))

		group.POST("/token/revoke", a.handler(func(c *gin.Context) error {
			if !a.tokenRoute(c) {
				return nil
			}
			if err := svc.RevokeToken(ctx(c), httpx.Body(c), a.rc(c)); err != nil {
				return err
			}
			noContent(c)
			return nil
		}))

		group.GET("/.well-known/jwks.json", a.handler(func(c *gin.Context) error {
			jwks, err := svc.JWKS()
			if err != nil {
				return err
			}
			c.Header("Cache-Control", "public, max-age=300") // JWT-KEY-004
			c.JSON(http.StatusOK, jwks)
			return nil
		}))
	}

	group.POST("/register", a.handler(func(c *gin.Context) error {
		result, err := svc.Register(ctx(c), httpx.Body(c), a.rc(c))
		if err != nil {
			return err
		}
		if result.SignedIn {
			a.setSessionCookie(c, result.Issued)
			c.JSON(http.StatusCreated, a.csrfField(gin.H{"user": result.User}, result.Issued.Session.ID))
			return nil
		}
		c.JSON(http.StatusAccepted, gin.H{"status": "accepted"})
		return nil
	}))

	group.POST("/login", a.handler(func(c *gin.Context) error {
		presented, _ := c.Get(presentedKey)
		user, issued, err := svc.Login(ctx(c), httpx.Body(c), presented.(string), a.rc(c))
		if err != nil {
			return err
		}
		a.setSessionCookie(c, issued)
		c.JSON(http.StatusOK, a.csrfField(gin.H{"user": user}, issued.Session.ID))
		return nil
	}))

	group.POST("/logout", a.handler(func(c *gin.Context) error {
		if viaBearer(c) {
			// Bearer logout revokes the token's session and leaves cookies alone (JWT-OPS-002).
			if session := a.Context(c); session != nil {
				if err := svc.LogoutSession(ctx(c), session, a.rc(c)); err != nil {
					return err
				}
			}
			noContent(c)
			return nil
		}
		presented, _ := c.Get(presentedKey)
		if err := svc.Logout(ctx(c), presented.(string), a.rc(c)); err != nil {
			return err
		}
		a.clearSessionCookie(c)
		noContent(c)
		return nil
	}))

	group.POST("/logout-all", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.LogoutAll(ctx(c), session, a.rc(c)); err != nil {
			return err
		}
		if !viaBearer(c) {
			a.clearSessionCookie(c)
		}
		noContent(c)
		return nil
	}))

	group.GET("/me", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		me, err := svc.CurrentUser(ctx(c), session)
		if err != nil {
			return err
		}
		body := gin.H{"user": me.User, "session": me.Session}
		if session.Transport == auth.TransportCookie {
			body = a.csrfField(body, session.Session.ID)
		}
		c.JSON(http.StatusOK, body)
		return nil
	}))

	group.GET("/sessions", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		sessions, err := svc.ListSessions(ctx(c), session)
		if err != nil {
			return err
		}
		c.JSON(http.StatusOK, gin.H{"sessions": sessions})
		return nil
	}))

	group.DELETE("/sessions/:id", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.RevokeSession(ctx(c), session, c.Param("id"), a.rc(c)); err != nil {
			return err
		}
		noContent(c)
		return nil
	}))

	group.POST("/email/verification", a.handler(func(c *gin.Context) error {
		if err := svc.RequestEmailVerification(ctx(c), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		c.JSON(http.StatusAccepted, gin.H{"status": "accepted"})
		return nil
	}))

	group.POST("/email/verify", a.handler(func(c *gin.Context) error {
		if err := svc.VerifyEmail(ctx(c), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		c.JSON(http.StatusOK, gin.H{"status": "verified"})
		return nil
	}))

	group.POST("/password/change", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if session.Transport == auth.TransportBearer {
			// Bearer: the session stays and a new token pair replaces the old one (JWT-OPS-003).
			pair, err := svc.ChangePasswordWithToken(ctx(c), session, httpx.Body(c), a.rc(c))
			if err != nil {
				return err
			}
			c.JSON(http.StatusOK, gin.H{
				"status": "changed", "tokenType": pair.TokenType, "accessToken": pair.AccessToken,
				"expiresIn": pair.ExpiresIn, "refreshToken": pair.RefreshToken,
			})
			return nil
		}
		issued, err := svc.ChangePassword(ctx(c), session, httpx.Body(c), a.rc(c))
		if err != nil {
			return err
		}
		a.setSessionCookie(c, issued)
		c.JSON(http.StatusOK, a.csrfField(gin.H{"status": "changed"}, issued.Session.ID))
		return nil
	}))

	group.POST("/password/reset-request", a.handler(func(c *gin.Context) error {
		if err := svc.RequestPasswordReset(ctx(c), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		c.JSON(http.StatusAccepted, gin.H{"status": "accepted"})
		return nil
	}))

	group.POST("/password/reset", a.handler(func(c *gin.Context) error {
		if err := svc.ResetPassword(ctx(c), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		noContent(c)
		return nil
	}))

	group.POST("/account/delete", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.DeleteAccount(ctx(c), session, httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		if !viaBearer(c) {
			a.clearSessionCookie(c)
		}
		noContent(c)
		return nil
	}))

	group.POST("/admin/users/:id/state", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.SetAccountState(ctx(c), session, c.Param("id"), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		noContent(c)
		return nil
	}))

	group.POST("/admin/users/:id/roles", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.AssignRole(ctx(c), session, c.Param("id"), httpx.Body(c), a.rc(c)); err != nil {
			return err
		}
		noContent(c)
		return nil
	}))

	group.DELETE("/admin/users/:id/roles/:role", a.handler(func(c *gin.Context) error {
		session, ok := a.authed(c)
		if !ok {
			return nil
		}
		if err := svc.RemoveRole(ctx(c), session, c.Param("id"), c.Param("role"), a.rc(c)); err != nil {
			return err
		}
		noContent(c)
		return nil
	}))
}
