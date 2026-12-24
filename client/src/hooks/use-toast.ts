import * as React from "react"
import { useEmployeeCrm } from "@/components/crm/employee-crm-context"
import { currentProtectedIdentity, protectedContextToken } from "@/lib/protected-actor"
import { toReadableText } from "@/lib/api-error"

import type {
  ToastActionElement,
  ToastProps,
} from "@/components/ui/toast"

const TOAST_LIMIT = 1
const TOAST_REMOVE_DELAY = 1000000

type ToasterToast = ToastProps & {
  id: string
  title?: React.ReactNode
  description?: React.ReactNode
  action?: ToastActionElement
  protectedContext?: string | null
}

const actionTypes = {
  ADD_TOAST: "ADD_TOAST",
  UPDATE_TOAST: "UPDATE_TOAST",
  DISMISS_TOAST: "DISMISS_TOAST",
  REMOVE_TOAST: "REMOVE_TOAST",
} as const

let count = 0

function genId() {
  count = (count + 1) % Number.MAX_SAFE_INTEGER
  return count.toString()
}

type ActionType = typeof actionTypes

type Action =
  | {
      type: ActionType["ADD_TOAST"]
      toast: ToasterToast
    }
  | {
      type: ActionType["UPDATE_TOAST"]
      toast: Partial<ToasterToast>
    }
  | {
      type: ActionType["DISMISS_TOAST"]
      toastId?: ToasterToast["id"]
    }
  | {
      type: ActionType["REMOVE_TOAST"]
      toastId?: ToasterToast["id"]
    }

interface State {
  toasts: ToasterToast[]
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

const addToRemoveQueue = (toastId: string) => {
  if (toastTimeouts.has(toastId)) {
    return
  }

  const timeout = setTimeout(() => {
    toastTimeouts.delete(toastId)
    dispatch({
      type: "REMOVE_TOAST",
      toastId: toastId,
    })
  }, TOAST_REMOVE_DELAY)

  toastTimeouts.set(toastId, timeout)
}

export const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "ADD_TOAST":
      return {
        ...state,
        toasts: [action.toast, ...state.toasts].slice(0, TOAST_LIMIT),
      }

    case "UPDATE_TOAST":
      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t
        ),
      }

    case "DISMISS_TOAST": {
      const { toastId } = action

      // ! Side effects ! - This could be extracted into a dismissToast() action,
      // but I'll keep it here for simplicity
      if (toastId) {
        addToRemoveQueue(toastId)
      } else {
        state.toasts.forEach((toast) => {
          addToRemoveQueue(toast.id)
        })
      }

      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                open: false,
              }
            : t
        ),
      }
    }
    case "REMOVE_TOAST":
      if (action.toastId === undefined) {
        return {
          ...state,
          toasts: [],
        }
      }
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      }
  }
}

const listeners: Array<(state: State) => void> = []

let memoryState: State = { toasts: [] }

export function clearProtectedToasts() {
  for(const item of [...memoryState.toasts]){
    if(item.protectedContext){
      const timeout=toastTimeouts.get(item.id);
      if(timeout)clearTimeout(timeout);
      toastTimeouts.delete(item.id);
      dispatch({type:"REMOVE_TOAST",toastId:item.id});
    }
  }
}

function dispatch(action: Action) {
  memoryState = reducer(memoryState, action)
  listeners.forEach((listener) => {
    listener(memoryState)
  })
}

type Toast = Omit<ToasterToast, "id">

/** Last line of defence: hundreds of callers pass `err.message`, so no response body, markup, SQL or stack trace may pass. */
export function readableToast<T extends Pick<ToasterToast, "title" | "description" | "variant">>(props: T): T {
  const strict = props.variant === "destructive"
  const clean = (value: React.ReactNode) => (typeof value === "string" && value ? toReadableText(value, { strict }) : value)
  return {
    ...props,
    ...(props.title !== undefined && { title: clean(props.title) }),
    ...(props.description !== undefined && { description: clean(props.description) }),
  }
}

function toast(input: Toast) {
  const props = readableToast(input)
  const id = genId()
  const context=props.protectedContext===undefined && currentProtectedIdentity()!=="anonymous"
    ?protectedContextToken():props.protectedContext;
  if(context && context!==protectedContextToken())
    return {id,suppressed:true,dismiss:()=>{},update:(_props:ToasterToast)=>{}};

  const update = (next: ToasterToast) =>
    (!context || context===protectedContextToken()) &&
    dispatch({
      type: "UPDATE_TOAST",
      toast: { ...readableToast(next), id },
    })
  const dismiss = () => dispatch({ type: "DISMISS_TOAST", toastId: id })

  dispatch({
    type: "ADD_TOAST",
    toast: {
      ...props,
      protectedContext:context,
      id,
      open: true,
      onOpenChange: (open) => {
        if (!open) dismiss()
      },
    },
  })

  return {
    id: id,
    dismiss,
    update,
  }
}

function useToast() {
  const [state, setState] = React.useState<State>(memoryState)
  const employee=useEmployeeCrm()
  const context=employee?protectedContextToken():null

  React.useEffect(() => {
    listeners.push(setState)
    return () => {
      const index = listeners.indexOf(setState)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }, [state])

  return {
    ...state,
    toast:(props:Toast)=>toast({...props,protectedContext:context}),
    dismiss: (toastId?: string) => dispatch({ type: "DISMISS_TOAST", toastId }),
  }
}

export { useToast, toast }
