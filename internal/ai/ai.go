// Package ai asks a language model that speaks the OpenAI way, at an address
// the user gives: a cloud service, a company's gateway or Ollama on this PC.
package ai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

// Message is one turn of a conversation. Role is "system", "user" or "assistant".
type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// The most that is kept of one answer.
const mostAnswer = 200_000

// A redirect would take the question, and perhaps the key, somewhere the user
// did not name.
var client = &http.Client{
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// Server is the part of an address that a key belongs to: scheme and host.
func Server(address string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(address))
	if err != nil || u.Host == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return "", errors.New("the server address must look like https://example.com/v1")
	}
	return strings.ToLower(u.Scheme + "://" + u.Host), nil
}

func request(ctx context.Context, method, address, path, key string, body []byte) (*http.Response, error) {
	if _, err := Server(address); err != nil {
		return nil, err
	}
	u, _ := url.Parse(strings.TrimSpace(address))
	ip := net.ParseIP(u.Hostname())
	here := strings.EqualFold(u.Hostname(), "localhost") || (ip != nil && ip.IsLoopback())
	if key != "" && u.Scheme != "https" && !here {
		return nil, errors.New("the key is not sent without encryption: use an https address")
	}
	r, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(u.String(), "/")+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	r.Header.Set("Content-Type", "application/json")
	if key != "" {
		r.Header.Set("Authorization", "Bearer "+key)
	}
	response, err := client.Do(r)
	if err != nil {
		return nil, fmt.Errorf("could not reach the server: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		defer response.Body.Close()
		return nil, problem(response, key)
	}
	return response, nil
}

// problem says what the server did not like, without repeating the key.
func problem(response *http.Response, key string) error {
	data, _ := io.ReadAll(io.LimitReader(response.Body, 4096))
	var said struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	text := ""
	if json.Unmarshal(data, &said) == nil {
		text = said.Error.Message
	}
	if key != "" {
		text = strings.ReplaceAll(text, key, "…")
	}
	if len(text) > 300 {
		text = strings.ToValidUTF8(text[:300], "") + "…"
	}
	if text != "" {
		return fmt.Errorf("the server said %s: %s", response.Status, text)
	}
	return fmt.Errorf("the server said %s", response.Status)
}

// Models lists what the server offers.
func Models(ctx context.Context, address, key string) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	response, err := request(ctx, http.MethodGet, address, "/models", key, nil)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	var list struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&list); err != nil {
		return nil, errors.New("the server did not give a list of models")
	}
	var names []string
	for _, m := range list.Data {
		if m.ID != "" && len(m.ID) < 200 {
			names = append(names, m.ID)
		}
	}
	slices.Sort(names)
	return names, nil
}

// Chat sends a conversation and gives the answer a piece at a time.
func Chat(ctx context.Context, address, key, model string, messages []Message, piece func(string)) error {
	body, err := json.Marshal(map[string]any{"model": model, "messages": messages, "stream": true})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	response, err := request(ctx, http.MethodPost, address, "/chat/completions", key, body)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	// The answer arrives as lines of "data: {…}", ending with "data: [DONE]".
	lines := bufio.NewScanner(io.LimitReader(response.Body, 8<<20))
	lines.Buffer(make([]byte, 64<<10), 1<<20)
	total, finished := 0, false
	for lines.Scan() {
		data, ok := strings.CutPrefix(lines.Text(), "data:")
		if !ok {
			continue
		}
		data = strings.TrimSpace(data)
		if data == "[DONE]" {
			finished = true
			break
		}
		var chunk struct {
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
		}
		if json.Unmarshal([]byte(data), &chunk) != nil || len(chunk.Choices) == 0 {
			continue
		}
		if text := chunk.Choices[0].Delta.Content; text != "" {
			if total += len(text); total > mostAnswer {
				return errors.New("the answer was too long, so it was cut off")
			}
			piece(text)
		}
		finished = finished || chunk.Choices[0].FinishReason != ""
	}
	if err := lines.Err(); err != nil {
		return fmt.Errorf("the answer was cut off: %w", err)
	}
	if !finished {
		return errors.New("the answer was cut off")
	}
	if total == 0 {
		return errors.New("the server gave no answer; check that the model is one for chat")
	}
	return nil
}
