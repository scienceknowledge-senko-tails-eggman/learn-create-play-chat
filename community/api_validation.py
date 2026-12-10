"""Validation shared by the Community and Sessions APIs."""


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def text(data, name, limit):
    value = data.get(name, "")
    if not isinstance(value, str) or not 0 < len(value.strip()) <= limit:
        raise ApiError(400, f"{name.capitalize()} must contain 1 to {limit} characters.")
    return value.strip()
